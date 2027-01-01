"use client";

import { formatSum, hasTotal, type MoneySum } from "@/lib/money";
import { DELETED_ITEMS, KEPT_ITEMS } from "@/lib/scanned-data";
import { breachCountLabel } from "@/lib/breaches";
import type { UserBreachesQueryResult } from "@/queryTypes";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { connectInboxUrl } from "@/lib/connect-inbox";
import { Skeleton } from "@/components/ui/skeleton";
import Input from "@/components/ui/input";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
    Mail,
    ShieldCheck,
    RefreshCw,
    Unplug,
    Loader2,
    AlertTriangle,
    Database,
    Lock,
    ExternalLink,
    CheckCircle,
    Eye,
    FileText,
    Zap,
    Download,
    Plus,
} from "lucide-react";
import Link from "next/link";
import { logout } from "@/utils/client-logout";
import { REAUTH_REQUIRED_CODE } from "@/utils/reauth-code";
import EmailPreferencesSection from "./_components/email-preferences-section";
import HiddenSitesSection from "./_components/hidden-sites-section";
import { fetchCurrentUser } from "@/hooks/use-get-user";
import ConnectAccountModal, { GoogleIcon, MicrosoftIcon } from "./_components/connect-account-modal";
import { PanelFooter, RowGroup, SettingsRow } from "./_components/settings-rows";
import { PageShell, PageHeader, Panel, Pill, DetailList, EmptyState, SectionLabel } from "@/components/app/surface";
import ChangePassword from "./_components/change-password";
import { usePrivacyReport } from "@/hooks/use-privacy-report";
import { BUSTER_SCAN_CREDITS, PAID_PLANS, isPaidPlan, planDisplayName, scanCreditsLabel, type PlanResponse } from "@/lib/plans";
import { usePaywall } from "../_components/upgrade_paywall";
import CancelFlowDialog from "../_components/cancel_flow_dialog";
import { Textarea } from "@/components/ui/textarea";
import { DELETE_REASONS, DELETE_REASON_DETAILS_MAX, deleteConfirmHint, deleteReasonQuestion, type DeleteReasonId } from "@/lib/delete-reasons";


// Type definitions
type EmailAccount = { 
    id: string; 
    gmail_address?: string; 
    outlook_address?: string; 
    created_at: string;
    status?: string;
};

type PlanData = PlanResponse;

// Same response the dashboard cards read (app/api/dashboard/overview), so both show the same numbers
type OverviewData = {
    value: MoneySum;
    subscriptionsCount: number;
    subscriptionsMonthly: MoneySum;
    newsletters: number;
    accounts: number;
};

type LatestSweepData = {
    sweepId: string | null;
    status: "pending" | "processing" | "completed" | "failed" | "cancelled" | null;
    servicesFound?: number;
    breachesFound?: number;
    completedAt?: string | null;
    startedAt?: string | null;
    lastCompletedAt?: string | null;
    hasCompletedScan?: boolean;
};

export default function SettingsPage() {
    const queryClient = useQueryClient();
    
    // User email for delete confirmation
    const [userEmail, setUserEmail] = useState("");
    
    // Dialog states
    const [disconnectDialogOpen, setDisconnectDialogOpen] = useState(false);
    const [deleteDataDialogOpen, setDeleteDataDialogOpen] = useState(false);
    const [deleteAccountDialogOpen, setDeleteAccountDialogOpen] = useState(false);
    const [connectAccountModalOpen, setConnectAccountModalOpen] = useState(false);
    
    // Confirmation inputs
    const [deleteConfirmText, setDeleteConfirmText] = useState("");
    const [deleteEmailConfirm, setDeleteEmailConfirm] = useState("");
    const [deleteReason, setDeleteReason] = useState<DeleteReasonId | null>(null);
    const [deleteReasonDetails, setDeleteReasonDetails] = useState("");
    const [deleteNeedsSignIn, setDeleteNeedsSignIn] = useState(false);
    const deleteHint = deleteConfirmHint(deleteEmailConfirm, userEmail);
    const resetDeleteAccountForm = () => {
        setDeleteEmailConfirm("");
        setDeleteReason(null);
        setDeleteReasonDetails("");
        setDeleteNeedsSignIn(false);
    };
    const closeDeleteAccountDialog = () => {
        setDeleteAccountDialogOpen(false);
        resetDeleteAccountForm();
    };
    
    // Account to disconnect
    const [accountToDisconnect, setAccountToDisconnect] = useState<{ 
        id: string; 
        email: string; 
        type: "gmail" | "microsoft" 
    } | null>(null);

    // Load user email
    useEffect(() => {
        const loadUser = async () => {
            const user = await fetchCurrentUser();
            if (user?.email) {
                setUserEmail(user.email);
            }
        };
        loadUser();
    }, []);

    // Fetch email accounts
    const { data: emailAccounts, isLoading: emailAccountsLoading } = useQuery({
        queryKey: ["emailAccounts"],
        queryFn: async (): Promise<{ gmailAccounts: EmailAccount[]; microsoftAccounts: EmailAccount[] }> => {
            const [gmailRes, microsoftRes] = await Promise.all([
                fetch("/api/gmail_account"),
                fetch("/api/microsoft_account"),
            ]);

            const gmail = gmailRes.ok ? await gmailRes.json() : { accounts: [] };
            const microsoft = microsoftRes.ok ? await microsoftRes.json() : { accounts: [] };

            return {
                gmailAccounts: gmail.accounts || [],
                microsoftAccounts: microsoft.accounts || [],
            };
        },
    });

    // Fetch plan
    const { data: planData, isLoading: planLoading } = useQuery<PlanData>({
        queryKey: ["plan"],
        queryFn: async () => {
            const res = await fetch("/api/plan");
            if (!res.ok) throw new Error("Failed to fetch plan");
            return res.json();
        },
    });

    // Fetch overview stats
    const { data: overviewData, isLoading: overviewLoading, isError: overviewError } = useQuery<OverviewData>({
        queryKey: ["dashboard-overview"],
        queryFn: async () => {
            const res = await fetch("/api/dashboard/overview");
            if (!res.ok) throw new Error("Failed to fetch overview");
            return res.json();
        },
    });

    // Fetch latest sweep (include read sweeps for settings page)
    const { data: sweepData, isLoading: sweepLoading, isError: sweepError } = useQuery<LatestSweepData>({
        queryKey: ["latestSweep", "settings"],
        queryFn: async () => {
            const res = await fetch("/api/sweep/status/latest?includeRead=true");
            if (!res.ok) throw new Error("Failed to fetch sweep");
            return res.json();
        },
    });

    // Breaches: the same count and check status as the dashboard and Accounts (lib/breaches.ts),
    // not the latest scan's number
    const { data: breachData, isLoading: breachLoading, isError: breachError } = useQuery<UserBreachesQueryResult>({
        queryKey: ["user_breaches"],
        queryFn: async () => {
            const res = await fetch("/api/user_breaches");
            if (!res.ok) throw new Error("Failed to fetch breaches");
            return res.json();
        },
    });

    // Disconnect email mutation
    const disconnectMutation = useMutation({
        mutationFn: async ({ id, type }: { id: string; type: "gmail" | "microsoft" }) => {
            const endpoint = type === "gmail" 
                ? `/api/gmail_account/delete`
                : `/api/microsoft_account/delete`;

            const res = await fetch(endpoint, {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ accountId: id }),
            });

            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                throw new Error(body.error || "Failed to disconnect");
            }

            return res.json();
        },
        onSuccess: () => {
            toast.success("Email disconnected successfully. Your data has been kept.");
            setDisconnectDialogOpen(false);
            setAccountToDisconnect(null);
            queryClient.invalidateQueries({ queryKey: ["emailAccounts"] });
        },
        onError: (error: Error) => {
            toast.error(error.message || "Failed to disconnect email");
        },
    });

    // Delete all data mutation
    const deleteDataMutation = useMutation({
        mutationFn: async () => {
            const res = await fetch("/api/delete_sweep_data", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
            });

            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                throw new Error(body.error || "Failed to delete data");
            }

            return res.json();
        },
        onSuccess: () => {
            // Scans used aren't reset (see KEPT_ITEMS), so don't promise a free rescan
            toast.success("Your scanned data has been deleted.");
            setDeleteDataDialogOpen(false);
            setDeleteConfirmText("");
            // Everything on screen came from the deleted data
            queryClient.invalidateQueries();
        },
        onError: (error: Error) => {
            toast.error(error.message || "Failed to delete data");
        },
    });

    // Delete account mutation
    const deleteAccountMutation = useMutation({
        mutationFn: async () => {
            const res = await fetch("/api/account/delete", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ reason: deleteReason, details: deleteReasonDetails }),
            });

            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                if (body.code === REAUTH_REQUIRED_CODE) {
                    setDeleteNeedsSignIn(true);
                    return false;
                }
                throw new Error(body.error || "Failed to delete account");
            }

            return true;
        },
        onSuccess: (deleted) => {
            if (!deleted) return;
            toast.success("Account deleted successfully");
            window.location.href = "/";
        },
        onError: (error: Error) => {
            toast.error(error.message || "Failed to delete account");
        },
    });

    // Cancel goes through the save-offer dialog first
    const [cancelFlowOpen, setCancelFlowOpen] = useState(false);

    // Handle billing portal
    const handleManageBilling = async () => {
        try {
            const res = await fetch("/api/stripe/customer_portal_session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
            });

            if (!res.ok) throw new Error("Failed to create billing portal session");

            const data = await res.json();
            window.location.href = data.url;
        } catch (error) {
            toast.error("Could not open billing portal. Please try again.");
            console.error("Billing portal error:", error);
        }
    };

    // Run scan handler
    const handleRunScan = () => {
        window.location.href = "/dashboard";
    };

    const gmailAccounts = emailAccounts?.gmailAccounts || [];
    const microsoftAccounts = emailAccounts?.microsoftAccounts || [];
    const totalAccounts = gmailAccounts.length + microsoftAccounts.length;
    const currentPlan = planData?.current_plan ?? "free";
    const isPaid = isPaidPlan(currentPlan);
    const isSubscriber = currentPlan === "pro" || currentPlan === "sentinel";
    const { openPaywall } = usePaywall();
    const { requestReport, downloadLatestReport, isGenerating: isReportGenerating, isLoadingLatest: isReportLatestLoading, latestReport } = usePrivacyReport({
        enabled: isPaid,
        onUpgradeRequired: () => openPaywall("report"),
    });

    const scanRunning = sweepData?.status === "processing" || sweepData?.status === "pending";
    const lastScanDate = sweepData?.lastCompletedAt ? new Date(sweepData.lastCompletedAt).toLocaleDateString() : null;
    const valueSkeleton = (w = "w-16") => <Skeleton className={`inline-block h-4 ${w} align-middle bg-foreground/10`} />;

    const inboxRow = (account: EmailAccount, type: "gmail" | "microsoft") => {
        const address = (type === "gmail" ? account.gmail_address : account.outlook_address) || "";
        const ProviderIcon = type === "gmail" ? GoogleIcon : MicrosoftIcon;
        return (
            <SettingsRow
                key={`${type}-${account.id}`}
                inline
                icon={
                    <span className="-mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background">
                        <ProviderIcon className="h-[18px] w-[18px]" />
                    </span>
                }
                title={<span className="block truncate">{address}</span>}
                description={
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="inline-flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />
                            Connected
                        </span>
                        {type === "gmail" && lastScanDate && (
                            <span className="text-foreground/60">Last scan {lastScanDate}</span>
                        )}
                    </span>
                }
                trailing={
                    <>
                        <Button
                            size="sm"
                            variant="ghost"
                            className="text-foreground/60 hover:text-foreground"
                            aria-label={`Reconnect ${address}`}
                            title="Reconnect"
                            onClick={() =>
                                (window.location.href = connectInboxUrl(type === "gmail" ? "gmail" : "outlook"))
                            }
                        >
                            <RefreshCw className="h-4 w-4" />
                            <span className="hidden sm:inline">Reconnect</span>
                        </Button>
                        <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                            aria-label={`Disconnect ${address}`}
                            title="Disconnect"
                            onClick={() => {
                                setAccountToDisconnect({ id: account.id, email: address, type });
                                setDisconnectDialogOpen(true);
                            }}
                        >
                            <Unplug className="h-4 w-4" />
                            <span className="hidden sm:inline">Disconnect</span>
                        </Button>
                    </>
                }
            />
        );
    };

    return (
        <PageShell narrow>
            <PageHeader
                title="Settings"
                description="Manage your account, connected emails, scan preferences, and privacy settings."
            />

            {/* Inboxes */}
            <section className="space-y-3">
                <SectionLabel>Inboxes</SectionLabel>
                <Panel title="Connected inboxes" description="Email accounts linked to GhostSweep for scanning." flush>
                    {emailAccountsLoading ? (
                        <div className="px-5 py-4 sm:px-6">
                            <Skeleton className="h-10 w-full bg-foreground/10" />
                        </div>
                    ) : totalAccounts === 0 ? (
                        <EmptyState
                            icon={<Mail className="h-5 w-5" />}
                            title="No email accounts connected"
                            body="Connect Gmail or Outlook so GhostSweep can find the accounts in your inbox."
                            action={<Button onClick={() => setConnectAccountModalOpen(true)}>Connect email</Button>}
                        />
                    ) : (
                        <>
                            <RowGroup>
                                {gmailAccounts.map((account) => inboxRow(account, "gmail"))}
                                {microsoftAccounts.map((account) => inboxRow(account, "microsoft"))}
                            </RowGroup>
                            <button
                                type="button"
                                onClick={() => setConnectAccountModalOpen(true)}
                                className="flex w-full items-center gap-3 border-t border-border px-5 py-3.5 text-left text-sm font-medium text-primary transition-colors hover:bg-foreground/[0.02] sm:px-6"
                            >
                                <Plus className="h-4 w-4" />
                                Add another account
                            </button>
                        </>
                    )}
                </Panel>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-xs text-foreground/60">
                    <span className="inline-flex items-center gap-1.5">
                        <Eye className="h-3.5 w-3.5 text-primary" />
                        Never changes your inbox
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                        CASA Tier 2 Certified
                    </span>
                </div>
            </section>

            {/* Scanning */}
            <section className="space-y-3">
                <SectionLabel>Scanning</SectionLabel>
                <Panel title="Scans" description="Control how and when GhostSweep scans your email." flush>
                    <DetailList
                        items={[
                            {
                                label: "Last scan",
                                value: sweepLoading
                                    ? valueSkeleton("w-20")
                                    : sweepError || !sweepData
                                        ? "Couldn't load"
                                        : sweepData.lastCompletedAt
                                            ? new Date(sweepData.lastCompletedAt).toLocaleDateString()
                                            : "Never",
                            },
                            {
                                label: "Status",
                                value: sweepLoading ? (
                                    valueSkeleton()
                                ) : (
                                    <span className="capitalize">
                                        {sweepError || !sweepData ? "Couldn't load" : sweepData.status || "Idle"}
                                    </span>
                                ),
                            },
                            {
                                // Same count as the dashboard and Accounts (lib/user-counts.ts), not the scan's raw service total
                                label: "Accounts",
                                value: overviewLoading
                                    ? valueSkeleton("w-12")
                                    : overviewError || !overviewData
                                        ? "Couldn't load"
                                        : overviewData.accounts,
                            },
                            {
                                label: "Breaches found",
                                value: breachLoading
                                    ? valueSkeleton("w-12")
                                    : breachError || !breachData
                                        ? "Couldn't load"
                                        : breachCountLabel(breachData.total, breachData.check),
                            },
                        ]}
                    />
                    <PanelFooter className="flex justify-end">
                        <Button onClick={handleRunScan} className="w-full sm:w-auto" disabled={scanRunning}>
                            {scanRunning ? (
                                <>
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    Scan in progress…
                                </>
                            ) : (
                                <>
                                    <Zap className="h-4 w-4" />
                                    Run scan now
                                </>
                            )}
                        </Button>
                    </PanelFooter>
                </Panel>
                <HiddenSitesSection />
            </section>

            {/* Notifications */}
            <section className="space-y-3">
                <SectionLabel>Notifications</SectionLabel>
                <EmailPreferencesSection />
            </section>

            {/* Privacy & data */}
            <section className="space-y-3">
                <SectionLabel>Privacy &amp; data</SectionLabel>
                <Panel title="Your data" description="What GhostSweep has found in your inbox so far." flush>
                    {overviewLoading ? (
                        <div className="space-y-3 px-5 py-4 sm:px-6">
                            <Skeleton className="h-4 w-40 bg-foreground/10" />
                            <Skeleton className="h-4 w-32 bg-foreground/10" />
                        </div>
                    ) : overviewError || !overviewData ? (
                        <p className="px-5 py-4 text-sm text-foreground/60 sm:px-6">Couldn&apos;t load your data summary.</p>
                    ) : (
                        <DetailList
                            items={[
                                { label: "Found values", value: formatSum(overviewData.value) },
                                {
                                    label: "Subscriptions",
                                    value: `${overviewData.subscriptionsCount} tracked (${formatSum(overviewData.subscriptionsMonthly)}${hasTotal(overviewData.subscriptionsMonthly) ? "/mo" : ""})`,
                                },
                                { label: "Newsletters", value: overviewData.newsletters },
                                { label: "Accounts", value: overviewData.accounts },
                                {
                                    label: "Last scan",
                                    value: sweepData?.lastCompletedAt ? new Date(sweepData.lastCompletedAt).toLocaleString() : "Never",
                                },
                            ]}
                        />
                    )}

                    {/* Privacy Report — paid plans only */}
                    {!planLoading && (
                        <div className="border-t border-border">
                            <SettingsRow
                                icon={<FileText className="h-4 w-4" />}
                                title={
                                    <span className="inline-flex flex-wrap items-center gap-2">
                                        Privacy report
                                        {!isPaid && <Pill tone="success">Buster &amp; Pro</Pill>}
                                    </span>
                                }
                                description={
                                    isPaid && latestReport?.generatedAt
                                        ? `Last generated ${new Date(latestReport.generatedAt).toLocaleDateString()}`
                                        : undefined
                                }
                                trailing={
                                    !isPaid ? (
                                        <Button variant="outline" size="sm" onClick={() => openPaywall("report")}>
                                            <Lock className="h-4 w-4" />
                                            Download Privacy Report
                                        </Button>
                                    ) : (
                                        <div className="flex flex-wrap gap-2">
                                            {latestReport && (
                                                <Button variant="outline" size="sm" onClick={downloadLatestReport}>
                                                    <Download className="h-4 w-4" />
                                                    Download last report
                                                </Button>
                                            )}
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={requestReport}
                                                disabled={isReportGenerating || isReportLatestLoading}
                                            >
                                                {isReportGenerating ? (
                                                    <Loader2 className="h-4 w-4 animate-spin" />
                                                ) : latestReport ? (
                                                    <RefreshCw className="h-4 w-4" />
                                                ) : (
                                                    <Download className="h-4 w-4" />
                                                )}
                                                {isReportGenerating ? "Generating report…" : latestReport ? "Regenerate report" : "Generate privacy report"}
                                            </Button>
                                        </div>
                                    )
                                }
                            />
                        </div>
                    )}
                </Panel>

                <Panel title="How we protect you" flush>
                    <ul className="grid gap-x-6 gap-y-3 px-5 py-5 text-sm text-foreground/70 sm:grid-cols-2 sm:px-6">
                        {[
                            "OAuth 2.0 (Google and Microsoft sign-in)",
                            "We never move or delete your email",
                            "We only send deletion requests you approve",
                            "CASA Tier 2 Certified",
                            "We never keep full emails",
                            "Delete your stored sweep data anytime",
                        ].map((item) => (
                            <li key={item} className="flex items-start gap-2.5">
                                <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                                {item}
                            </li>
                        ))}
                    </ul>
                    <PanelFooter className="flex flex-wrap items-center gap-x-5 gap-y-2">
                        <Link href="/privacy" className="inline-flex items-center gap-1 text-sm text-foreground/60 transition-colors hover:text-foreground">
                            Privacy Policy
                            <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                        <Link href="/terms" className="inline-flex items-center gap-1 text-sm text-foreground/60 transition-colors hover:text-foreground">
                            Terms of Service
                            <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                    </PanelFooter>
                </Panel>
            </section>

            {/* Plan & billing */}
            <section className="space-y-3">
                <SectionLabel>Plan &amp; billing</SectionLabel>
                <Panel flush>
                    <DetailList
                        items={[
                            {
                                label: "Current plan",
                                value: planLoading ? (
                                    valueSkeleton("w-24")
                                ) : (
                                    <span className="inline-flex items-center gap-2">
                                        {currentPlan !== "free" && (
                                            <span className="text-sm font-normal text-foreground/60">
                                                {PAID_PLANS[currentPlan].price} {PAID_PLANS[currentPlan].period}
                                            </span>
                                        )}
                                        <Pill tone={isPaid ? "success" : "neutral"}>
                                            {planDisplayName(currentPlan, planData?.scan_credits_remaining)}
                                        </Pill>
                                    </span>
                                ),
                            },
                            ...(isSubscriber && planData?.renews_at
                                ? [{ label: "Next renewal", value: new Date(planData.renews_at).toLocaleDateString() }]
                                : []),
                        ]}
                    />
                    <PanelFooter>
                        {isSubscriber ? (
                            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                                <Button
                                    variant="ghost"
                                    onClick={() => setCancelFlowOpen(true)}
                                    className="text-foreground/60 hover:text-foreground"
                                >
                                    Cancel subscription
                                </Button>
                                <Button variant="outline" onClick={handleManageBilling}>
                                    Manage billing
                                    <ExternalLink className="h-4 w-4" />
                                </Button>
                                <CancelFlowDialog open={cancelFlowOpen} onOpenChange={setCancelFlowOpen} />
                            </div>
                        ) : currentPlan === "buster" ? (
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                                <p className="text-sm text-foreground/60">
                                    Your Buster Pass includes {scanCreditsLabel(BUSTER_SCAN_CREDITS)} and never expires. Go Pro for unlimited scans and always-on monitoring.
                                </p>
                                <Button asChild className="shrink-0">
                                    <Link href="/dashboard/billing?plan=pro">Upgrade to Pro</Link>
                                </Button>
                            </div>
                        ) : (
                            <div className="flex justify-end">
                                <Button onClick={() => openPaywall("generic")} className="w-full sm:w-auto">
                                    Upgrade to Buster or Pro
                                </Button>
                            </div>
                        )}
                    </PanelFooter>
                </Panel>
            </section>

            {/* Security */}
            <section className="space-y-3">
                <SectionLabel>Security</SectionLabel>
                <Panel title="Password" description="Set or change the password you use to sign in.">
                    <ChangePassword />
                </Panel>
            </section>

            {/* Destructive actions, kept apart at the bottom */}
            <section className="space-y-3">
                <SectionLabel>Danger zone</SectionLabel>
                <Panel tone="danger" flush>
                    <RowGroup>
                        <SettingsRow
                            icon={<Database className="h-4 w-4" />}
                            title="Delete all scanned data"
                            description="Permanently deletes everything GhostSweep found in your inbox. Your account stays open."
                            trailing={
                                <Button
                                    variant="outline"
                                    onClick={() => setDeleteDataDialogOpen(true)}
                                    className="w-full border-red-500/30 text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 sm:w-auto"
                                >
                                    Delete data
                                </Button>
                            }
                        />
                        <SettingsRow
                            tone="danger"
                            icon={<AlertTriangle className="h-4 w-4" />}
                            title="Delete account permanently"
                            description="This will delete all your data, cancel your subscription, and remove your account forever."
                            trailing={
                                <Button
                                    variant="destructive"
                                    onClick={() => setDeleteAccountDialogOpen(true)}
                                    className="w-full sm:w-auto"
                                >
                                    Delete account
                                </Button>
                            }
                        />
                    </RowGroup>
                </Panel>
            </section>

            {/* Disconnect Email Dialog */}
            <AlertDialog open={disconnectDialogOpen} onOpenChange={setDisconnectDialogOpen}>
                <AlertDialogContent className="border border-border bg-card">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="break-words">
                            Disconnect {accountToDisconnect?.email}?
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-foreground/60">
                            This will stop scanning this email account. Your existing data will be kept. 
                            You can reconnect anytime.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                if (accountToDisconnect) {
                                    disconnectMutation.mutate({
                                        id: accountToDisconnect.id,
                                        type: accountToDisconnect.type,
                                    });
                                }
                            }}
                            disabled={disconnectMutation.isPending}
                        >
                            {disconnectMutation.isPending ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                "Disconnect"
                            )}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Delete All Data Dialog */}
            <AlertDialog open={deleteDataDialogOpen} onOpenChange={setDeleteDataDialogOpen}>
                <AlertDialogContent className="border border-border bg-card">
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Delete all scanned data?
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-foreground/60">
                            Everything GhostSweep found in your inbox is permanently deleted.{" "}
                            <span className="text-red-600 dark:text-red-400 font-medium">This can&apos;t be undone.</span>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="max-h-[45vh] overflow-y-auto space-y-4 text-xs">
                        <div>
                            <p className="font-medium text-foreground mb-1.5">Deleted</p>
                            <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                                {DELETED_ITEMS.map((item) => <li key={item}>{item}</li>)}
                            </ul>
                        </div>
                        <div>
                            <p className="font-medium text-foreground mb-1.5">Kept</p>
                            <ul className="space-y-1.5 text-muted-foreground">
                                {KEPT_ITEMS.map((item) => (
                                    <li key={item.what}>
                                        <span className="text-foreground/80">{item.what}.</span> {item.howLong}.
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <p className="text-muted-foreground">
                            To remove everything, including your login and billing details, delete your account instead.
                        </p>
                    </div>
                    <div className="py-4">
                        <label className="text-sm text-muted-foreground mb-2 block">
                            Type <span className="font-mono text-foreground">DELETE</span> to confirm:
                        </label>
                        <Input
                            id="delete-data-confirm"
                            value={deleteConfirmText}
                            onChange={setDeleteConfirmText}
                            placeholder="DELETE"
                            className="border-border bg-background"
                        />
                    </div>
                    <AlertDialogFooter>
                        <AlertDialogCancel onClick={() => setDeleteConfirmText("")}>
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => deleteDataMutation.mutate()}
                            className="bg-red-600 text-white hover:bg-red-700"
                            disabled={deleteConfirmText !== "DELETE" || deleteDataMutation.isPending}
                        >
                            {deleteDataMutation.isPending ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                "Delete All Data"
                            )}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Delete Account Dialog */}
            <AlertDialog
                open={deleteAccountDialogOpen}
                onOpenChange={(open) => {
                    setDeleteAccountDialogOpen(open);
                    if (!open) resetDeleteAccountForm();
                }}
            >
                <AlertDialogContent className="max-h-[90vh] overflow-y-auto border border-border bg-card">
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Delete your account permanently?
                        </AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <div className="space-y-3 text-foreground/60">
                                <p>This will:</p>
                                <ul className="list-disc list-inside space-y-1 text-sm">
                                    <li>Delete all your scanned data</li>
                                    <li>Cancel your Pro subscription (if active)</li>
                                    <li>Revoke Gmail/Outlook access</li>
                                    <li>Delete your account permanently</li>
                                </ul>
                                <p className="text-red-600 dark:text-red-400 font-medium">
                                    This action cannot be undone.
                                </p>
                            </div>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <fieldset className="space-y-2 pt-2">
                        <legend className="text-sm text-muted-foreground mb-2">
                            Why are you leaving? (optional)
                        </legend>
                        <div className="space-y-1.5">
                            {DELETE_REASONS.map((r) => (
                                <label
                                    key={r.id}
                                    className={`flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors ${
                                        deleteReason === r.id
                                            ? "border-red-500/50 bg-red-500/5 text-foreground"
                                            : "border-border text-foreground/80 hover:bg-foreground/[0.03]"
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="delete-reason"
                                        value={r.id}
                                        checked={deleteReason === r.id}
                                        onChange={() => {
                                            setDeleteReason(r.id);
                                            setDeleteReasonDetails("");
                                        }}
                                        className="accent-red-500"
                                    />
                                    {r.label}
                                </label>
                            ))}
                        </div>
                        {deleteReasonQuestion(deleteReason) && (
                            <Textarea
                                id="delete-reason-details"
                                value={deleteReasonDetails}
                                onChange={(e) => setDeleteReasonDetails(e.target.value)}
                                maxLength={DELETE_REASON_DETAILS_MAX}
                                placeholder={deleteReasonQuestion(deleteReason) ?? undefined}
                                aria-label={deleteReasonQuestion(deleteReason) ?? undefined}
                                className="border-border bg-background"
                                autoFocus={deleteReason === "other"}
                            />
                        )}
                        {/* One other way to fix it, for the reasons that have one. Deleting stays one step away. */}
                        {deleteReason === "too_expensive" && planData && !isPaid && (
                            <LeavingAlternative
                                text={`The ${PAID_PLANS.buster.name} is ${PAID_PLANS.buster.price} once, with no subscription. It unlocks everything your scan found.`}
                                action="See the Buster Pass"
                                onClick={() => (window.location.href = "/dashboard/billing?plan=buster")}
                            />
                        )}
                        {deleteReason === "too_expensive" && isSubscriber && (
                            <LeavingAlternative
                                text="You can cancel your subscription and keep a free account."
                                action="Cancel subscription instead"
                                onClick={() => {
                                    closeDeleteAccountDialog();
                                    setCancelFlowOpen(true);
                                }}
                            />
                        )}
                        {deleteReason === "privacy" && (
                            <LeavingAlternative
                                text="You can disconnect your inbox in Settings and we lose access. The breach check and username search work without it. You can also delete everything we found."
                                action="Delete scanned data instead"
                                onClick={() => {
                                    closeDeleteAccountDialog();
                                    setDeleteDataDialogOpen(true);
                                }}
                            />
                        )}
                        <p className="text-xs text-muted-foreground">We keep your reason, and any reports or feedback you sent us, without your name or email.</p>
                    </fieldset>
                    <div className="py-4">
                        <label htmlFor="delete-email-confirm" className="text-sm text-muted-foreground mb-2 block">
                            Type your email <span className="font-mono text-foreground">{userEmail}</span> to confirm:
                        </label>
                        <Input
                            id="delete-email-confirm"
                            value={deleteEmailConfirm}
                            onChange={setDeleteEmailConfirm}
                            placeholder={userEmail}
                            className="border-border bg-background"
                        />
                        <p aria-live="polite" className="mt-2 min-h-4 text-xs text-muted-foreground">
                            {deleteHint}
                        </p>
                    </div>
                    {deleteNeedsSignIn && (
                        <div role="alert" className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] p-3">
                            <p className="text-xs text-amber-800 dark:text-amber-300">
                                Your account hasn&apos;t been deleted yet. For your security, this needs a recent sign-in.
                                Sign in again, then come back here within 15 minutes.
                            </p>
                            <Button size="sm" variant="outline" onClick={() => logout({ scope: "local" })}>
                                Sign in again
                            </Button>
                        </div>
                    )}
                    <AlertDialogFooter>
                        <AlertDialogCancel onClick={resetDeleteAccountForm}>
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                // Stay open: the answer (progress, or "sign in again") shows in this dialog
                                e.preventDefault();
                                deleteAccountMutation.mutate();
                            }}
                            className="bg-red-600 text-white hover:bg-red-700"
                            disabled={deleteHint !== null || deleteAccountMutation.isPending}
                        >
                            {deleteAccountMutation.isPending ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                "Delete Account Forever"
                            )}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Connect Account Modal */}
            <ConnectAccountModal 
                open={connectAccountModalOpen} 
                onOpenChangeAction={setConnectAccountModalOpen} 
            />
        </PageShell>
    );
}

/** Something that may solve the reason for leaving, shown under it in the delete dialog. */
function LeavingAlternative({ text, action, onClick }: { text: string; action: string; onClick: () => void }) {
    return (
        <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3 text-sm">
            <p className="text-foreground/70">{text}</p>
            <button type="button" onClick={onClick} className="font-medium text-primary underline-offset-4 hover:underline">
                {action}
            </button>
        </div>
    );
}

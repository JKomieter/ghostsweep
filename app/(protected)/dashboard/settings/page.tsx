"use client";

import { formatCents } from "@/lib/subscriptions";
import { DELETED_ITEMS, KEPT_ITEMS } from "@/lib/scanned-data";
import { breachCountLabel } from "@/lib/breaches";
import type { UserBreachesQueryResult } from "@/queryTypes";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
    Shield,
    ShieldCheck,
    Trash2,
    RefreshCw,
    Unplug,
    Loader2,
    Crown,
    AlertTriangle,
    Database,
    Lock,
    ExternalLink,
    CheckCircle,
    Eye,
    FileText,
    Zap,
    Settings,
    Download,
} from "lucide-react";
import Link from "next/link";
import EmailPreferencesSection from "./_components/email-preferences-section";
import HiddenSitesSection from "./_components/hidden-sites-section";
import { fetchCurrentUser } from "@/hooks/use-get-user";
import ConnectAccountModal from "./_components/connect-account-modal";
import ChangePassword from "./_components/change-password";
import { usePrivacyReport } from "@/hooks/use-privacy-report";
import { BUSTER_SCAN_CREDITS, PAID_PLANS, isPaidPlan, planDisplayName, scanCreditsLabel, type PlanResponse } from "@/lib/plans";
import { usePaywall } from "../_components/upgrade_paywall";
import CancelFlowDialog from "../_components/cancel_flow_dialog";
import { Textarea } from "@/components/ui/textarea";
import { DELETE_REASONS, DELETE_REASON_DETAILS_MAX, deleteReasonText, type DeleteReasonId } from "@/lib/delete-reasons";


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
    valueCents: number;
    subscriptionsCount: number;
    subscriptionsMonthlyCents: number;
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

// Settings Section Component
function SettingsSection({ 
    title, 
    description, 
    icon: Icon, 
    children,
    danger = false,
}: { 
    title: string; 
    description?: string; 
    icon: React.ElementType;
    children: React.ReactNode;
    danger?: boolean;
}) {
    return (
        <div className={`rounded-xl border p-6 ${
            danger 
                ? "border-red-500/30 bg-red-500/5" 
                : "border-foreground/10 bg-card"
        }`}>
            <div className="flex items-start gap-3 mb-4">
                <div className={`p-2 rounded-lg ${
                    danger ? "bg-red-500/10" : "bg-foreground/5"
                }`}>
                    <Icon className={`h-5 w-5 ${
                        danger ? "text-red-600 dark:text-red-400" : "text-cyan-600 dark:text-cyan-400"
                    }`} />
                </div>
                <div>
                    <h2 className={`text-lg font-semibold ${
                        danger ? "text-red-600 dark:text-red-400" : "text-foreground"
                    }`}>{title}</h2>
                    {description && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                            {description}
                        </p>
                    )}
                </div>
            </div>
            {children}
        </div>
    );
}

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
    const deleteReasonValid = deleteReasonText(deleteReason, deleteReasonDetails) !== null;
    const resetDeleteAccountForm = () => {
        setDeleteEmailConfirm("");
        setDeleteReason(null);
        setDeleteReasonDetails("");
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
                throw new Error(body.error || "Failed to delete account");
            }

            return res.json();
        },
        onSuccess: () => {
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

    return (
        <main className="min-h-screen p-4 md:p-8 max-w-4xl mx-auto">
            <div className="mb-8">
                <div className="flex items-center gap-3 mb-2">
                    <Settings className="h-6 w-6 text-cyan-600 dark:text-cyan-400" />
                    <h1 className="text-2xl font-bold text-foreground">Settings</h1>
                </div>
                <p className="text-sm text-muted-foreground">
                    Manage your account, connected emails, scan preferences, and privacy settings.
                </p>
            </div>

            <div className="space-y-6">
                {/* Connected Accounts Section */}
                <SettingsSection
                    title="Connected Accounts"
                    description="Manage email accounts linked to GhostSweep for scanning"
                    icon={Mail}
                >
                    <div className="space-y-4">
                        {/* Security badges */}
                        <div className="flex flex-wrap gap-2 mb-4">
                            <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                                <Eye className="h-3 w-3 mr-1" />
                                Never changes your inbox
                            </Badge>
                            <Badge className="bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
                                <ShieldCheck className="h-3 w-3 mr-1" />
                                CASA Tier 2 Certified
                            </Badge>
                        </div>

                        {emailAccountsLoading ? (
                            <div className="space-y-2">
                                <Skeleton className="h-14 w-full bg-foreground/10" />
                            </div>
                        ) : totalAccounts === 0 ? (
                            <div className="text-center py-6 border border-dashed border-foreground/20 rounded-lg">
                                <Mail className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                                <p className="text-sm text-muted-foreground mb-3">
                                    No email accounts connected
                                </p>
                                <Button 
                                    size="sm" 
                                    className="bg-primary hover:bg-primary/90"
                                    onClick={() => setConnectAccountModalOpen(true)}
                                >
                                    Connect Email
                                </Button>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {gmailAccounts.map((account) => (
                                    <div 
                                        key={account.id}
                                        className="flex items-center justify-between rounded-lg border border-foreground/10 bg-background/40 px-4 py-3"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 rounded-md bg-red-500/10">
                                                <Mail className="h-4 w-4 text-red-600 dark:text-red-400" />
                                            </div>
                                            <div>
                                                <p className="text-sm font-medium text-foreground">
                                                    {account.gmail_address}
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    <CheckCircle className="h-3 w-3 inline mr-1 text-emerald-600 dark:text-emerald-400" />
                                                    Connected
                                                    {sweepData?.lastCompletedAt && (
                                                        <span className="ml-2">
                                                            • Last scan: {new Date(sweepData.lastCompletedAt).toLocaleDateString()}
                                                        </span>
                                                    )}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                className="text-muted-foreground hover:text-foreground"
                                                onClick={() => window.location.href = "/api/google/oauth/start"}
                                            >
                                                <RefreshCw className="h-4 w-4" />
                                            </Button>
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                className="text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-500/10"
                                                onClick={() => {
                                                    setAccountToDisconnect({
                                                        id: account.id,
                                                        email: account.gmail_address || "",
                                                        type: "gmail",
                                                    });
                                                    setDisconnectDialogOpen(true);
                                                }}
                                            >
                                                <Unplug className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </div>
                                ))}

                                {microsoftAccounts.map((account) => (
                                    <div 
                                        key={account.id}
                                        className="flex items-center justify-between rounded-lg border border-foreground/10 bg-background/40 px-4 py-3"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 rounded-md bg-blue-500/10">
                                                <Mail className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                                            </div>
                                            <div>
                                                <p className="text-sm font-medium text-foreground">
                                                    {account.outlook_address}
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    <CheckCircle className="h-3 w-3 inline mr-1 text-emerald-600 dark:text-emerald-400" />
                                                    Connected
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                className="text-muted-foreground hover:text-foreground"
                                                onClick={() => window.location.href = "/api/microsoft/authorize"}
                                            >
                                                <RefreshCw className="h-4 w-4" />
                                            </Button>
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                className="text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-500/10"
                                                onClick={() => {
                                                    setAccountToDisconnect({
                                                        id: account.id,
                                                        email: account.outlook_address || "",
                                                        type: "microsoft",
                                                    });
                                                    setDisconnectDialogOpen(true);
                                                }}
                                            >
                                                <Unplug className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </div>
                                ))}

                                <Button 
                                    variant="outline" 
                                    size="sm" 
                                    className="w-full mt-3"
                                    onClick={() => setConnectAccountModalOpen(true)}
                                >
                                    + Add another account
                                </Button>
                            </div>
                        )}
                    </div>
                </SettingsSection>

                {/* Scan Settings Section */}
                <SettingsSection
                    title="Scan Settings"
                    description="Control how and when GhostSweep scans your email"
                    icon={RefreshCw}
                >
                    <div className="space-y-4">
                        {/* Scan info */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div className="p-3 rounded-lg bg-background/40 border border-foreground/10">
                                <p className="text-xs text-muted-foreground">Last scan</p>
                                {sweepLoading ? (
                                    <Skeleton className="h-5 w-20 mt-1 bg-foreground/10" />
                                ) : (
                                    <p className="text-sm font-medium text-foreground">
                                        {sweepError || !sweepData
                                            ? "Couldn't load"
                                            : sweepData.lastCompletedAt
                                                ? new Date(sweepData.lastCompletedAt).toLocaleDateString()
                                                : "Never"}
                                    </p>
                                )}
                            </div>
                            <div className="p-3 rounded-lg bg-background/40 border border-foreground/10">
                                <p className="text-xs text-muted-foreground">Status</p>
                                {sweepLoading ? (
                                    <Skeleton className="h-5 w-16 mt-1 bg-foreground/10" />
                                ) : (
                                    <p className="text-sm font-medium text-foreground capitalize">
                                        {sweepError || !sweepData ? "Couldn't load" : sweepData.status || "Idle"}
                                    </p>
                                )}
                            </div>
                            <div className="p-3 rounded-lg bg-background/40 border border-foreground/10">
                                {/* Same count as the dashboard and Accounts (lib/user-counts.ts), not the scan's raw service total */}
                                <p className="text-xs text-muted-foreground">Accounts</p>
                                {overviewLoading ? (
                                    <Skeleton className="h-5 w-12 mt-1 bg-foreground/10" />
                                ) : (
                                    <p className="text-sm font-medium text-foreground">
                                        {overviewError || !overviewData ? "Couldn't load" : overviewData.accounts}
                                    </p>
                                )}
                            </div>
                            <div className="p-3 rounded-lg bg-background/40 border border-foreground/10">
                                <p className="text-xs text-muted-foreground">Breaches found</p>
                                {breachLoading ? (
                                    <Skeleton className="h-5 w-12 mt-1 bg-foreground/10" />
                                ) : (
                                    <p className="text-sm font-medium text-foreground">
                                        {breachError || !breachData
                                            ? "Couldn't load"
                                            : breachCountLabel(breachData.total, breachData.check)}
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* Run scan now button */}
                        <Button 
                            onClick={handleRunScan}
                            className="w-full bg-primary hover:bg-primary/90"
                            disabled={sweepData?.status === "processing" || sweepData?.status === "pending"}
                        >
                            {sweepData?.status === "processing" || sweepData?.status === "pending" ? (
                                <>
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                    Scan in progress...
                                </>
                            ) : (
                                <>
                                    <Zap className="h-4 w-4 mr-2" />
                                    Run Scan Now
                                </>
                            )}
                        </Button>
                    </div>
                </SettingsSection>

                <EmailPreferencesSection />

                <HiddenSitesSection />

                {/* Privacy & Data Section */}
                <SettingsSection
                    title="Privacy & Data"
                    description="Control your data and understand our privacy practices"
                    icon={Shield}
                >
                    <div className="space-y-4">
                        {/* Data summary */}
                        <div className="p-4 rounded-lg bg-background/40 border border-foreground/10">
                            <div className="flex items-center gap-2 mb-3">
                                <Database className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                                <p className="text-sm font-medium text-foreground">Your Data</p>
                            </div>
                            {overviewLoading ? (
                                <div className="space-y-2">
                                    <Skeleton className="h-4 w-40 bg-foreground/10" />
                                    <Skeleton className="h-4 w-32 bg-foreground/10" />
                                </div>
                            ) : overviewError || !overviewData ? (
                                <p className="text-xs text-muted-foreground">Couldn&apos;t load your data summary.</p>
                            ) : (
                                <ul className="text-xs text-muted-foreground space-y-1">
                                    <li>• Found values: {formatCents(overviewData.valueCents)}</li>
                                    <li>• Subscriptions: {overviewData.subscriptionsCount} tracked ({formatCents(overviewData.subscriptionsMonthlyCents)}/mo)</li>
                                    <li>• Newsletters: {overviewData.newsletters}</li>
                                    <li>• Accounts: {overviewData.accounts}</li>
                                    <li>• Last scan: {sweepData?.lastCompletedAt ? new Date(sweepData.lastCompletedAt).toLocaleString() : "Never"}</li>
                                </ul>
                            )}
                        </div>

                        {/* Security info */}
                        <div className="p-4 rounded-lg bg-background/40 border border-foreground/10">
                            <div className="flex items-center gap-2 mb-3">
                                <Lock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                <p className="text-sm font-medium text-foreground">Your Security</p>
                            </div>
                            <ul className="text-xs text-muted-foreground space-y-1">
                                <li>• OAuth 2.0 (Google and Microsoft sign-in)</li>
                                <li>• We never move or delete your email</li>
                                <li>• We only send deletion requests you approve</li>
                                <li>• CASA Tier 2 Certified</li>
                                <li>• We never keep full emails</li>
                                <li>• Delete your stored sweep data anytime</li>
                            </ul>
                        </div>

                        {/* Privacy Report — paid plans only */}
                        {!planLoading && !isPaid && (
                            <Button
                                variant="outline"
                                onClick={() => openPaywall("report")}
                                className="w-full border-cyan-500/30 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10"
                            >
                                <Lock className="h-4 w-4 mr-2" />
                                Download Privacy Report
                                <span className="ml-auto rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                    Buster &amp; Pro
                                </span>
                            </Button>
                        )}
                        {isPaid && latestReport && (
                            <Button
                                variant="outline"
                                onClick={downloadLatestReport}
                                className="w-full border-cyan-500/50 bg-cyan-500/5 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/15"
                            >
                                <Download className="h-4 w-4 mr-2" />
                                Download Last Report
                                {latestReport.generatedAt && (
                                    <span className="ml-auto text-xs text-cyan-500/70">
                                        {new Date(latestReport.generatedAt).toLocaleDateString()}
                                    </span>
                                )}
                            </Button>
                        )}
                        {isPaid && (
                            <Button
                                variant="outline"
                                onClick={requestReport}
                                disabled={isReportGenerating || isReportLatestLoading}
                                className="w-full border-cyan-500/30 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10"
                            >
                                {isReportGenerating ? (
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                ) : (
                                    <Download className="h-4 w-4 mr-2" />
                                )}
                                {isReportGenerating ? "Generating report…" : latestReport ? "Regenerate Report" : "Generate Privacy Report"}
                            </Button>
                        )}

                        {/* Action button */}
                        <Button
                            variant="outline"
                            onClick={() => setDeleteDataDialogOpen(true)}
                            className="w-full border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10"
                        >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Delete All Scanned Data
                        </Button>

                        {/* Policy links */}
                        <div className="flex items-center gap-4 pt-2 border-t border-foreground/10">
                            <Link 
                                href="/privacy" 
                                className="text-xs text-muted-foreground hover:text-foreground transition flex items-center gap-1"
                            >
                                <FileText className="h-3 w-3" />
                                Privacy Policy
                                <ExternalLink className="h-3 w-3" />
                            </Link>
                            <Link 
                                href="/terms" 
                                className="text-xs text-muted-foreground hover:text-foreground transition flex items-center gap-1"
                            >
                                <FileText className="h-3 w-3" />
                                Terms of Service
                                <ExternalLink className="h-3 w-3" />
                            </Link>
                        </div>
                    </div>
                </SettingsSection>

                {/* Account & Billing Section */}
                <SettingsSection
                    title="Account & Billing"
                    description="Manage your subscription and payment settings"
                    icon={Crown}
                >
                    <div className="space-y-4">
                        {/* Plan info */}
                        <div className="flex items-center justify-between p-4 rounded-lg bg-background/40 border border-foreground/10">
                            <div>
                                <p className="text-xs text-muted-foreground mb-1">Current plan</p>
                                {planLoading ? (
                                    <Skeleton className="h-6 w-24 bg-foreground/10" />
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <Badge className={
                                            isPaid
                                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40"
                                                : "bg-foreground/10 text-foreground border border-foreground/40"
                                        }>
                                            {planDisplayName(currentPlan, planData?.scan_credits_remaining)}
                                        </Badge>
                                        {currentPlan !== "free" && (
                                            <span className="text-xs text-muted-foreground">
                                                {PAID_PLANS[currentPlan].price} {PAID_PLANS[currentPlan].period}
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>
                            {isSubscriber && planData?.renews_at && (
                                <div className="text-right">
                                    <p className="text-xs text-muted-foreground">Next renewal</p>
                                    <p className="text-sm font-medium text-foreground">
                                        {new Date(planData.renews_at).toLocaleDateString()}
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* Action buttons */}
                        {isSubscriber ? (
                            <div className="flex flex-wrap gap-3">
                                <Button
                                    variant="outline"
                                    onClick={handleManageBilling}
                                    className="flex-1"
                                >
                                    Manage Billing
                                    <ExternalLink className="h-4 w-4 ml-2" />
                                </Button>
                                <Button
                                    variant="outline"
                                    onClick={() => setCancelFlowOpen(true)}
                                    className="flex-1 border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10"
                                >
                                    Cancel Subscription
                                </Button>
                                <CancelFlowDialog open={cancelFlowOpen} onOpenChange={setCancelFlowOpen} />
                            </div>
                        ) : (
                            currentPlan === "buster" ? (
                                <div className="space-y-2">
                                    <p className="text-xs text-muted-foreground">
                                        Your Buster Pass includes {scanCreditsLabel(BUSTER_SCAN_CREDITS)} and never expires. Go Pro for unlimited scans and always-on monitoring.
                                    </p>
                                    <Link href="/dashboard/billing?plan=pro" className="block">
                                        <Button className="w-full bg-primary hover:bg-primary/90">
                                            <Crown className="h-4 w-4 mr-2" />
                                            Upgrade to Pro
                                        </Button>
                                    </Link>
                                </div>
                            ) : (
                                <Button
                                    onClick={() => openPaywall("generic")}
                                    className="w-full bg-primary hover:bg-primary/90"
                                >
                                    <Crown className="h-4 w-4 mr-2" />
                                    Upgrade to Buster or Pro
                                </Button>
                            )
                        )}
                    </div>
                </SettingsSection>

                {/* Password Section */}
                <SettingsSection
                    title="Password"
                    description="Set or change the password you use to sign in"
                    icon={Lock}
                >
                    <ChangePassword />
                </SettingsSection>

                {/* Danger Zone Section */}
                <SettingsSection
                    title="Danger Zone"
                    description="Irreversible actions that affect your account"
                    icon={AlertTriangle}
                    danger
                >
                    <div className="space-y-4">
                        <div className="flex items-center justify-between p-4 rounded-lg border border-red-500/20 bg-red-500/5">
                            <div>
                                <p className="text-sm font-medium text-foreground">Delete Account Permanently</p>
                                <p className="text-xs text-muted-foreground">
                                    This will delete all your data, cancel your subscription, and remove your account forever.
                                </p>
                            </div>
                            <Button
                                variant="destructive"
                                onClick={() => setDeleteAccountDialogOpen(true)}
                                className="shrink-0"
                            >
                                <Trash2 className="h-4 w-4 mr-2" />
                                Delete Account
                            </Button>
                        </div>
                    </div>
                </SettingsSection>
            </div>

            {/* Disconnect Email Dialog */}
            <AlertDialog open={disconnectDialogOpen} onOpenChange={setDisconnectDialogOpen}>
                <AlertDialogContent className="bg-card border border-foreground/10">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2">
                            <Unplug className="h-5 w-5 text-amber-700 dark:text-amber-400" />
                            Disconnect {accountToDisconnect?.email}?
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-muted-foreground">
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
                            className="bg-amber-500 hover:bg-amber-600"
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
                <AlertDialogContent className="bg-card border border-foreground/10">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2 text-red-600 dark:text-red-400">
                            <Trash2 className="h-5 w-5" />
                            Delete All Scanned Data?
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-muted-foreground">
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
                            className="bg-background/40 border-foreground/10"
                        />
                    </div>
                    <AlertDialogFooter>
                        <AlertDialogCancel onClick={() => setDeleteConfirmText("")}>
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => deleteDataMutation.mutate()}
                            className="bg-red-500 hover:bg-red-600"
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
                <AlertDialogContent className="bg-card border border-red-500/30">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2 text-red-600 dark:text-red-400">
                            <AlertTriangle className="h-5 w-5" />
                            Delete Account Permanently?
                        </AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <div className="text-muted-foreground space-y-3">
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
                            Why are you leaving?
                        </legend>
                        <div className="space-y-1.5">
                            {DELETE_REASONS.map((r) => (
                                <label
                                    key={r.id}
                                    className={`flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors ${
                                        deleteReason === r.id
                                            ? "border-red-500/50 bg-red-500/5 text-foreground"
                                            : "border-foreground/10 text-foreground/80 hover:bg-foreground/5"
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="delete-reason"
                                        value={r.id}
                                        checked={deleteReason === r.id}
                                        onChange={() => setDeleteReason(r.id)}
                                        className="accent-red-500"
                                    />
                                    {r.label}
                                </label>
                            ))}
                        </div>
                        {deleteReason === "other" && (
                            <Textarea
                                id="delete-reason-details"
                                value={deleteReasonDetails}
                                onChange={(e) => setDeleteReasonDetails(e.target.value)}
                                maxLength={DELETE_REASON_DETAILS_MAX}
                                placeholder="Tell us what we could have done better"
                                className="bg-background/40 border-foreground/10"
                                autoFocus
                            />
                        )}
                    </fieldset>
                    <div className="py-4">
                        <label className="text-sm text-muted-foreground mb-2 block">
                            Type your email <span className="font-mono text-foreground">{userEmail}</span> to confirm:
                        </label>
                        <Input
                        id="delete-email-confirm"
                            value={deleteEmailConfirm}
                            onChange={setDeleteEmailConfirm}
                            placeholder={userEmail}
                            className="bg-background/40 border-foreground/10"
                        />
                    </div>
                    <AlertDialogFooter>
                        <AlertDialogCancel onClick={resetDeleteAccountForm}>
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => deleteAccountMutation.mutate()}
                            className="bg-red-500 hover:bg-red-600"
                            disabled={deleteEmailConfirm !== userEmail || !deleteReasonValid || deleteAccountMutation.isPending}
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
        </main>
    );
}

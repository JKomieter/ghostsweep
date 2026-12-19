// components/dashboard-title.tsx
"use client";

import { showReadyToScan } from "@/lib/onboarding";
import { useEffect, useCallback } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import SweepDialog from "./sweep_dialog";
import ScanFeedbackPrompt from "./scan_feedback_prompt";
import { useState } from "react";
import * as pixel from "@/lib/meta-pixels";
import { OutLookLogo, GmailLogo } from "@/svgs";
import { usePaywall } from "./upgrade_paywall";
import { trackFunnel } from "@/lib/analytics";
import { scanResultSummary } from "@/lib/sweep-queue";

const EmailIcon = ({ type }: { type: "gmail" | "outlook" | null }) => {
    if (type === "gmail") return <GmailLogo className="h-3.5 w-3.5" />;
    if (type === "outlook") return <OutLookLogo className="h-3.5 w-3.5" />;
    return null;
};

type LatestSweepResponse = {
    sweepId: string | null;
    status: "pending" | "processing" | "completed" | "failed" | "cancelled" | null;
    progress?: number | null;
    phase?: string | null;
    phaseLabel?: string | null;
    phaseStep?: number | null;
    phaseCount?: number | null;
    messagesProcessed?: number | null;
    servicesFound?: number | null;
    breachesFound?: number | null;
    startedAt?: string | null;
    completedAt?: string | null;
    lastCompletedAt?: string | null;
    hasCompletedScan?: boolean;
    message?: string;
    errorMessage?: string | null;
    /** Waiting for another try after a busy provider or an unread inbox */
    retrying?: boolean;
    nextAttemptAt?: string | null;
    emailsScanned?: number | null;
    /** The dashboard's account count after the scan, and how many are new */
    accountsTotal?: number | null;
    accountsNew?: number | null;
    /** Each inbox's newest scan: "Queued", "Scanning 40%", "Done", "Failed, retrying" */
    inboxes?: InboxStatus[];
    anyActive?: boolean;
};

type InboxStatus = {
    sweepId: string;
    email: string | null;
    provider: string | null;
    state: "queued" | "scanning" | "retrying" | "done" | "failed" | "cancelled";
    label: string;
    nextAttemptAt: string | null;
    errorMessage: string | null;
};

// Phase key type
type PhaseKey =
    | "account_discovery"
    | "metadata_extraction"
    | "service_normalisation"
    | "account_classification"
    | "data_ingestion"
    | "newsletter_extraction"
    | "value_extraction";

// Human-readable phase labels
const PHASE_LABELS: Record<PhaseKey, string> = {
    account_discovery: "Discovering your accounts…",
    metadata_extraction: "Extracting email metadata…",
    service_normalisation: "Identifying services…",
    account_classification: "Classifying accounts…",
    data_ingestion: "Processing your data…",
    newsletter_extraction: "Finding newsletters…",
    value_extraction: "Detecting hidden value…",
};

const isPhaseKey = (phase: string): phase is PhaseKey => {
    return phase in PHASE_LABELS;
};

const getPhaseLabel = (phase?: string | null, fallbackLabel?: string | null): string => {
    if (phase && isPhaseKey(phase)) {
        return PHASE_LABELS[phase];
    }
    return fallbackLabel ?? "Scanning your inbox…";
};

export default function DashboardTitle() {
    const { openPaywall } = usePaywall();
    const [isConnecting, setIsConnecting] = useState(false);
    const [sweepDialogOpen, setSweepDialogOpen] = useState(false);
    const [lastNotifiedStatus, setLastNotifiedStatus] = useState<string | null>(null);
    const [sweepLongNotified, setSweepLongNotified] = useState(false);
    const [completedSweep, setCompletedSweep] = useState<{ id: string; servicesFound: number } | null>(null);
    const queryClient = useQueryClient();
    const [isCancelling, setIsCancelling] = useState(false);
    const [selectedEmail, setSelectedEmail] = useState<string>("");
    const [selectedProvider, setSelectedProvider] = useState<"gmail" | "outlook" | null>(null);

    // ✅ React to the result of a Gmail/Outlook connection (set by the OAuth callbacks)
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const googleError = params.get('google_oauth_error');
        const microsoftError = params.get('microsoft_oauth_error');
        const connected = params.get('connected');
        const account = params.get('account');

        const describeError = (reason: string, provider: string) => {
            if (reason === 'denied') return `${provider} access wasn't granted, so we can't scan that inbox yet. Try again and allow access on the permission screen.`;
            if (reason === 'already_linked') return `That ${provider} inbox is already connected to a different GhostSweep account. Sign in to that account, or connect a different inbox.`;
            return `There was an issue connecting your ${provider} account. Please try again.`;
        };

        if (googleError) {
            toast.error('Gmail connection failed', { description: describeError(googleError, 'Gmail'), duration: 8000 });
        }

        if (microsoftError) {
            toast.error('Outlook connection failed', { description: describeError(microsoftError, 'Outlook'), duration: 8000 });
        }

        if ((connected === 'gmail' || connected === 'outlook') && account) {
            toast.success(`${connected === 'gmail' ? 'Gmail' : 'Outlook'} connected`, {
                description: `${account} is ready to scan.`,
            });
            // Pick the inbox they just connected and put the scan one click away.
            // One-time read of the OAuth redirect result on mount, so setting state here is intended.
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setSelectedEmail(account);
            setSelectedProvider(connected);
            setSweepDialogOpen(true);
            // First inbox ever (decided server-side). The params are cleared below, so a refresh can't resend it.
            if (params.get('signup') === '1') {
                trackFunnel({ name: "inbox_first_connected", props: { provider: connected } });
            }
            queryClient.invalidateQueries({ queryKey: [connected === 'gmail' ? 'gmailAccount' : 'microsoftAccount'] });
        }

        if (googleError || microsoftError || connected) {
            window.history.replaceState({}, document.title, window.location.pathname);
        }
    }, [queryClient]);

    // Fetch accounts
    const [gmailQuery, microsoftQuery] = useQueries({
        queries: [
            {
                queryKey: ["gmailAccount"],
                queryFn: async (): Promise<{ accounts: Array<{ id: string; gmail_address: string; created_at: string }> }> => {
                    const res = await fetch("/api/gmail_account");
                    if (!res.ok) throw new Error("Failed to fetch Gmail account");
                    return res.json();
                },
                refetchOnWindowFocus: false,
            },
            {
                queryKey: ["microsoftAccount"],
                queryFn: async (): Promise<{ accounts: Array<{ id: string; outlook_address: string; created_at: string }> }> => {
                    const res = await fetch("/api/microsoft_account");
                    if (!res.ok) throw new Error("Failed to fetch Microsoft account");
                    return res.json();
                },
                refetchOnWindowFocus: false,
            },
        ],
    });

    const gmailData = gmailQuery.data;
    const microsoftData = microsoftQuery.data;

    // Plan
    const { data: plan } = useQuery({
        queryKey: ["plan"],
        queryFn: async (): Promise<{ current_plan: "free" | "buster" | "pro"; scan_credits_remaining?: number }> => {
            const res = await fetch("/api/plan");
            if (!res.ok) throw new Error("Failed to fetch plan data");
            return res.json();
        },
    });

    // Latest sweep
    const { data: latestSweep, refetch: refetchLatestSweep } = useQuery({
        queryKey: ["latestSweep"],
        queryFn: async (): Promise<LatestSweepResponse> => {
            const res = await fetch("/api/sweep/status/latest");
            if (!res.ok) throw new Error("Failed to fetch latest sweep");
            return res.json();
        },
        refetchInterval: (query) => {
            const data = query.state.data;
            if (!data) return false;
            return data.status === "pending" || data.status === "processing" || data.status === "cancelled" || data.anyActive
                ? 5000
                : false;
        },
        refetchOnWindowFocus: true,
    });

    const gmailAddress = gmailData?.accounts?.[0]?.gmail_address ?? null;
    const outlookAddress = microsoftData?.accounts?.[0]?.outlook_address ?? null;
    const connectedEmail = gmailAddress || outlookAddress;
    const accountsLoaded = gmailQuery.isSuccess && microsoftQuery.isSuccess;
    const sweepLoaded = latestSweep !== undefined;
    const totalAccountsCount = (gmailData?.accounts?.length || 0) + (microsoftData?.accounts?.length || 0);
    const isInProgress =
        latestSweep?.status === "pending" || latestSweep?.status === "processing" || !!latestSweep?.anyActive;
    const inboxStatuses = latestSweep?.inboxes ?? [];
    const failedSweep = latestSweep?.status === "failed";
    const needsReconnect = failedSweep && isReconnectError(latestSweep?.errorMessage);

    // Set default selected email when accounts load
    useEffect(() => {
        if (!selectedEmail) {
            if (gmailData?.accounts && gmailData.accounts.length > 0) {
                setSelectedEmail(gmailData.accounts[0].gmail_address);
                setSelectedProvider("gmail");
            } else if (microsoftData?.accounts && microsoftData.accounts.length > 0) {
                setSelectedEmail(microsoftData.accounts[0].outlook_address);
                setSelectedProvider("outlook");
            }
        }
    }, [gmailData?.accounts, microsoftData?.accounts, selectedEmail]);

    // Toast notifications for completed/failed sweeps
    useEffect(() => {
        if (!latestSweep?.sweepId) return;

        const sweepKey = `${latestSweep.sweepId}-${latestSweep.status}`;

        if (lastNotifiedStatus === sweepKey) return;

        if (latestSweep.status === "completed") {
            setLastNotifiedStatus(sweepKey);
            setCompletedSweep({ id: latestSweep.sweepId, servicesFound: latestSweep.accountsTotal ?? 0 });

            Promise.all([
                queryClient.invalidateQueries({ queryKey: ["user_services"] }),
                queryClient.invalidateQueries({ queryKey: ["user_breaches"] }),
                queryClient.invalidateQueries({ queryKey: ["metrics"] }),
                queryClient.invalidateQueries({ queryKey: ["deletion_requests"] }),
                queryClient.invalidateQueries({ queryKey: ["notifications", "latest"] }),
                queryClient.invalidateQueries({ queryKey: ["plan"] }),
            ]);

            toast.success("Scan complete: here's what has your data", {
                // The dashboard's own numbers, so the toast, the email and the cards agree
                description: `${scanResultSummary(latestSweep)} Your cleanup plan starts with the riskiest ones.`,
                // No upgrade button here: the dashboard shows one offer at a time (lib/next-steps)
            });

            trackFunnel({
                name: "sweep_completed",
                props: { accounts_found: latestSweep.servicesFound || 0, breaches_found: latestSweep.breachesFound || 0 },
            });

            pixel.event("Search", {
                content_category: "email_scan",
                accounts_found: latestSweep.servicesFound || 0,
                breaches_found: latestSweep.breachesFound || 0,
            });
        }

        if (latestSweep.status === "cancelled") {
            setLastNotifiedStatus(sweepKey);

            Promise.all([
                queryClient.invalidateQueries({ queryKey: ["latestSweep"] }),
                queryClient.invalidateQueries({ queryKey: ["metrics"] }),
                queryClient.invalidateQueries({ queryKey: ["notifications", "latest"] }),
            ]);

            pixel.event("Search", {
                content_category: "email_scan",
                accounts_found: latestSweep.servicesFound || 0,
                breaches_found: latestSweep.breachesFound || 0,
            });

            toast("Scan cancelled", {
                description: "No more inbox processing will occur.",
            });
        }

        if (latestSweep.status === "failed") {
            setLastNotifiedStatus(sweepKey);

            if (isReconnectError(latestSweep.errorMessage)) {
                toast.error("Account reconnection required", {
                    description: "Your email access has expired. Please reconnect your account to continue.",
                    duration: 10000,
                    action: {
                        label: "Reconnect",
                        onClick: () => {
                            // Redirect to appropriate OAuth based on error message
                            if (latestSweep.errorMessage?.toLowerCase().includes('outlook') || 
                                latestSweep.errorMessage?.toLowerCase().includes('microsoft')) {
                                window.location.href = "/api/microsoft/oauth";
                            } else {
                                window.location.href = "/api/google/oauth/start";
                            }
                        },
                    },
                });
            } else {
                toast.error("Your scan didn't finish", {
                    description: "Nothing was lost, and it didn't count toward your scans. Try again from the dashboard.",
                });
            }
        }
    }, [
        latestSweep?.sweepId,
        latestSweep?.status,
        latestSweep?.servicesFound,
        latestSweep?.breachesFound,
        lastNotifiedStatus,
        queryClient,
        latestSweep?.errorMessage,
    ]);

    const getElapsedMinutes = useCallback(() => {
        if (!latestSweep?.startedAt) return 0;
        const elapsed = Date.now() - new Date(latestSweep.startedAt).getTime();
        return Math.floor(elapsed / 60000);
    }, [latestSweep?.startedAt]);

    useEffect(() => {
        if (!isInProgress || !latestSweep?.startedAt) return;

        const elapsedMinutes = getElapsedMinutes();

        if (elapsedMinutes >= 3 && !sweepLongNotified) {
            setSweepLongNotified(true);
            toast.info("Scan in progress", {
                description: "Processing your inbox. This can take up to 20 minutes depending on your email volume. You can leave this window open and we'll keep working.",
            });
        }

        if (latestSweep?.status === "completed" || latestSweep?.status === "failed") {
            setSweepLongNotified(false);
        }
    }, [latestSweep?.startedAt, latestSweep?.status, isInProgress, sweepLongNotified, getElapsedMinutes]);

    const onSweep = async () => {
        // Another inbox scanning doesn't stop this one: it queues. The server says if this inbox is already queued.
        if (!selectedEmail || !selectedProvider) {
            toast.error("No account selected", {
                description: "Please select an email account to scan.",
            });
            return;
        }

        toast.info(isInProgress ? "Queued: it starts when the current scan finishes" : "Starting your scan in the background…", {
            description: "This typically takes 10-20 minutes depending on your email volume. You can close this window and we'll keep working.",
        });

        try {
            const res = await fetch("/api/sweep/run", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: selectedEmail, email_provider: selectedProvider }),
            });
            const json = await res.json();

            if (!res.ok) {
                if (json.code === "GMAIL_ACCOUNT_NOT_FOUND") {
                    toast.error("No Gmail account connected", {
                        description: "Please connect your Gmail first.",
                    });
                    return;
                } else if (json.code === "MONTHLY_LIMIT_REACHED") {
                    toast.error("You've used this month's free scan", {
                        description: "Upgrade to Pro for unlimited scans.",
                        action: {
                            label: "Upgrade",
                            onClick: () => {
                                openPaywall("generic");
                            },
                        },
                    });
                    return;
                } else if (json.code === "SWEEP_IN_PROGRESS") {
                    toast.warning("Scan already in progress", {
                        description: json.message,
                    });
                    refetchLatestSweep();
                    return;
                } else {
                    throw new Error(json.error || "Sweep failed");
                }
            }

            trackFunnel({ name: "sweep_started", props: { provider: selectedProvider } });
            refetchLatestSweep();
            setSweepDialogOpen(false);
        } catch (error) {
            console.error("Error starting sweep:", error);
            toast.error("Couldn't start your scan", {
                description: "Please try again later.",
            });
        }
    };

    const onScanAll = async () => {
        try {
            const res = await fetch("/api/sweep/run-all", { method: "POST" });
            const json = await res.json();
            if (!res.ok) {
                if (json.code === "MONTHLY_LIMIT_REACHED" || json.code === "NOT_ENOUGH_SCANS") {
                    toast.error("Not enough scans left for every inbox", {
                        description: json.message,
                        action: { label: "Upgrade", onClick: () => openPaywall("generic") },
                    });
                } else if (json.code === "SWEEP_IN_PROGRESS") {
                    toast.info("Already on it", { description: json.message });
                    refetchLatestSweep();
                } else {
                    throw new Error(json.error || "Scan all failed");
                }
                return;
            }
            toast.info(`Scanning ${json.sweeps.length} inbox${json.sweeps.length === 1 ? "" : "es"}, one after another`, {
                description: "You'll get one email when they're all done. You can close this window.",
            });
            trackFunnel({ name: "sweep_started", props: { provider: "all" } });
            refetchLatestSweep();
            setSweepDialogOpen(false);
        } catch (error) {
            console.error("Error starting scan-all:", error);
            toast.error("Couldn't start your scans", { description: "Please try again later." });
        }
    };

    const getButtonText = () => {
        if (!latestSweep?.status) return "Run scan";

        switch (latestSweep.status) {
            case "pending":
                return latestSweep.retrying ? "Retrying soon…" : "Scan queued…";
            case "processing":
                return latestSweep.progress
                    ? `Processing ${latestSweep.progress}%`
                    : "Processing…";
            case "completed":
            case "failed":
            default:
                return "Run scan";
        }
    };

    const onCancelSweep = useMutation({
        mutationFn: async () => {
            const res = await fetch(`/api/sweep/cancel/${latestSweep?.sweepId}`, {
                method: "POST",
            });
            const json = await res.json();
            if (!res.ok) {
                throw new Error(json.error || "Couldn't cancel your scan");
            }
            return json;
        },
        onMutate: () => {
            setIsCancelling(true);
        },
        onSuccess: () => {
            toast.success("Stopping your scan", {
                description: "It will stop in a moment.",
            });
            queryClient.invalidateQueries({ queryKey: ["latestSweep"] });
        },
        onError: (error) => {
            console.error("Error cancelling sweep:", error);
            toast.error("Couldn't cancel your scan", {
                description: error.message || "Please try again later.",
            });
        },
        onSettled: () => {
            setIsCancelling(false);
        },
    });

    // Helper to get display info for selected email
    // const getSelectedEmailDisplay = (): { email: string; provider: "gmail" | "outlook" } | null => {
    //     if (!selectedEmail) return null;

    //     const isGmail = gmailData?.accounts?.some(acc => acc.gmail_address === selectedEmail);
    //     return {
    //         email: selectedEmail,
    //         provider: isGmail ? "gmail" : "outlook"
    //     };
    // };

    // const selectedDisplay = getSelectedEmailDisplay();

    return (
        <>
            {/* HEADER */}
            <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="space-y-1">
                    <h1 className="text-lg font-semibold text-foreground md:text-xl">
                        GhostSweep Dashboard
                    </h1>
                    <p className="text-xs text-foreground/60 md:text-sm">
                        Map your accounts, breaches, and deletion requests in one place.
                    </p>
                </div>

                <div className="flex w-full flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-end">
                    {/* Email status pill */}
                    <div className={`inline-flex items-center justify-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                        connectedEmail 
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-100" 
                            : "border-yellow-500/30 bg-yellow-500/10 text-yellow-800 dark:text-yellow-200"
                    }`}>
                        {connectedEmail ? (
                            <div className="flex items-center gap-1.5">
                                <EmailIcon type={gmailAddress ? "gmail" : "outlook"} />
                                <span className="text-emerald-800 dark:text-emerald-200 max-w-[150px] sm:max-w-none truncate">
                                    {connectedEmail}
                                </span>
                                {totalAccountsCount > 1 && (
                                    <span className="ml-0.5 rounded-md bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-100 whitespace-nowrap">
                                        +{totalAccountsCount - 1} more
                                    </span>
                                )}
                            </div>
                        ) : (
                            <span>
                                Connect email
                            </span>
                        )}
                    </div>

                    {/* Run Sweep button */}
                    <Button
                        size="sm"
                        className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-primary-foreground font-medium transition-colors"
                        onClick={() => setSweepDialogOpen(true)}
                        disabled={isInProgress}
                    >
                        {isInProgress ? (
                            <span className="flex items-center gap-2">
                                <Loader2 className="h-4 w-4 animate-spin" />
                                {getButtonText()}
                            </span>
                        ) : !connectedEmail ? (
                            "Connect Account"
                        ) : (
                            getButtonText()
                        )}
                    </Button>
                </div>
            </div>

            {/* First-run guidance: stays until the first scan, unlike the one-time onboarding popup */}
            {accountsLoaded && !connectedEmail && (
                <div className="mb-4 rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-5 sm:p-6">
                    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                        <div className="space-y-1.5">
                            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                Step 2 of 3
                            </p>
                            <h2 className="text-base font-semibold text-foreground md:text-lg">
                                Connect your inbox to find your forgotten accounts
                            </h2>
                            <p className="text-xs text-foreground/60 md:text-sm max-w-xl">
                                We scan for sign-ups, receipts and gift cards. We never change your email or keep full messages, and you can disconnect anytime.
                            </p>
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row shrink-0">
                            <a href="/api/google/oauth/start" onClick={() => setIsConnecting(true)}>
                                <Button disabled={isConnecting} className="w-full gap-2 bg-foreground text-background hover:bg-foreground/90">
                                    <GmailLogo className="h-4 w-4" />
                                    Connect Gmail
                                </Button>
                            </a>
                            <a href="/api/microsoft/oauth" onClick={() => setIsConnecting(true)}>
                                <Button disabled={isConnecting} variant="outline" className="w-full gap-2 border-foreground/15">
                                    <OutLookLogo className="h-4 w-4" />
                                    Connect Outlook
                                </Button>
                            </a>
                        </div>
                    </div>
                </div>
            )}

            {showReadyToScan({ connectedEmail, sweepLoaded, hasCompletedScan: latestSweep?.hasCompletedScan, scanInProgress: isInProgress }) && (
                <div className="mb-4 rounded-lg border border-cyan-500/25 bg-cyan-500/5 p-5 sm:p-6">
                    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                        <div className="space-y-1.5">
                            <p className="text-xs font-medium text-cyan-700 dark:text-cyan-400">
                                Step 3 of 3
                            </p>
                            <h2 className="text-base font-semibold text-foreground md:text-lg">
                                Ready to scan {selectedEmail || connectedEmail}
                            </h2>
                            <p className="text-xs text-foreground/60 md:text-sm max-w-xl">
                                The scan runs in the background. You can close this tab and we&apos;ll notify you when your results are ready.
                            </p>
                        </div>
                        <Button onClick={onSweep} className="shrink-0 gap-2 bg-primary hover:bg-primary/90 text-primary-foreground">
                            Scan my inbox
                        </Button>
                    </div>
                </div>
            )}

            {/* Background sweep banner */}
            {isInProgress && latestSweep && (
                <div className="mb-4 flex flex-col gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-800 dark:text-foreground sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span className="font-medium">
                                {latestSweep.retrying
                                    ? `${latestSweep.errorMessage ?? "Scan didn't finish, we'll retry automatically."}${latestSweep.nextAttemptAt ? ` Next try around ${new Date(latestSweep.nextAttemptAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` : ""}`
                                    : latestSweep.status === "pending"
                                        ? "Queued: your scan starts shortly"
                                        : getPhaseLabel(latestSweep.phase, latestSweep.phaseLabel)}
                            </span>
                        </div>
                        {inboxStatuses.length > 1 && (
                            <ul className="mt-1 space-y-0.5 text-[11px] text-cyan-800/90 dark:text-cyan-200/90">
                                {inboxStatuses.map((i) => (
                                    <li key={i.sweepId} className="flex items-center gap-2">
                                        <EmailIcon type={i.provider === "outlook" ? "outlook" : i.provider === "gmail" ? "gmail" : null} />
                                        <span className="truncate max-w-[200px]">{i.email}</span>
                                        <span className={i.state === "failed" || i.state === "retrying" ? "text-amber-700 dark:text-amber-300" : "font-medium"}>{i.label}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="text-[11px] text-cyan-800/80 dark:text-cyan-200/80">
                            {latestSweep.phaseStep && latestSweep.phaseCount ? (
                                <>
                                    Phase {latestSweep.phaseStep} of {latestSweep.phaseCount}
                                    {" • "}
                                </>
                            ) : null}
                            {typeof latestSweep.messagesProcessed === "number" && (
                                <>
                                    {latestSweep.messagesProcessed.toLocaleString()} messages processed
                                    {" • "}
                                </>
                            )}
                            {getElapsedMinutes() > 0 && (
                                <>Running {getElapsedMinutes()} min</>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        {typeof latestSweep.progress === "number" && (
                            <>
                                <div className="hidden h-1.5 w-32 overflow-hidden rounded-full bg-cyan-900/50 sm:block">
                                    <div
                                        className="h-full bg-primary transition-all duration-300"
                                        style={{ width: `${latestSweep.progress}%` }}
                                    />
                                </div>
                                <span className="text-[11px] font-semibold text-cyan-800 dark:text-cyan-200">
                                    {latestSweep.progress}%
                                </span>
                            </>
                        )}

                        <Button
                            size="sm"
                            variant="ghost"
                            disabled={isCancelling || latestSweep.status === "cancelled"}
                            onClick={() => onCancelSweep.mutate()}
                            className="h-8 text-[11px] text-cyan-800 dark:text-foreground hover:bg-foreground/10"
                        >
                            {latestSweep.status === "cancelled"
                                ? "Stopping…"
                                : isCancelling
                                    ? "Stopping…"
                                    : "Cancel scan"}
                        </Button>
                    </div>
                </div>
            )}

            {/* OAuth Error Banner - shows when last sweep failed due to token issue */}
            {/* Failed for another reason: say so plainly and put the retry right here */}
            {failedSweep && !needsReconnect && (
                <div className="mb-4 flex flex-col gap-3 rounded-lg border border-foreground/10 bg-card px-4 py-4 text-sm sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                        <div>
                            <p className="font-medium text-foreground">Your last scan didn&apos;t finish</p>
                            <p className="mt-0.5 text-xs text-foreground/60">
                                {latestSweep?.errorMessage ?? "Something went wrong on our side."} Nothing was lost, and a scan
                                that doesn&apos;t finish never counts toward your {plan?.current_plan === "free" ? "free scan" : "scans"}.
                            </p>
                        </div>
                    </div>
                    <Button size="sm" onClick={onSweep} className="ml-8 shrink-0 gap-1.5 sm:ml-0">
                        <RefreshCw className="h-3.5 w-3.5" />
                        Scan again
                    </Button>
                </div>
            )}

            {needsReconnect && (
                <div className="mb-4 flex flex-col gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                        <AlertTriangle className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div>
                            <p className="font-medium text-amber-800 dark:text-amber-100">Account Reconnection Required</p>
                            <p className="text-xs text-amber-800/80 dark:text-amber-200/80 mt-0.5">
                                Your email access token has expired. Please reconnect your account to continue scanning.
                            </p>
                        </div>
                    </div>
                    <div className="flex gap-2 ml-8 sm:ml-0">
                        {gmailData?.accounts && gmailData.accounts.length > 0 && (
                            <a href="/api/google/oauth/start">
                                <Button size="sm" variant="outline" className="gap-1.5 border-amber-500/30 text-amber-800 dark:text-amber-100 hover:bg-amber-500/20 text-xs">
                                    <RefreshCw className="h-3.5 w-3.5" />
                                    Reconnect Gmail
                                </Button>
                            </a>
                        )}
                        {microsoftData?.accounts && microsoftData.accounts.length > 0 && (
                            <a href="/api/microsoft/oauth">
                                <Button size="sm" variant="outline" className="gap-1.5 border-amber-500/30 text-amber-800 dark:text-amber-100 hover:bg-amber-500/20 text-xs">
                                    <RefreshCw className="h-3.5 w-3.5" />
                                    Reconnect Outlook
                                </Button>
                            </a>
                        )}
                    </div>
                </div>
            )}

            {/* SWEEP DIALOG */}
            <SweepDialog
                open={sweepDialogOpen}
                onOpenChangeAction={setSweepDialogOpen}
                isInProgress={isInProgress}
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                latestSweep={latestSweep as any}
                getElapsedMinutesAction={getElapsedMinutes}
                // Right after OAuth the account list may still be refetching; the inbox from the redirect counts as connected
                connectedEmail={connectedEmail || selectedEmail || null}
                gmailAccounts={gmailData?.accounts || []}
                microsoftAccounts={microsoftData?.accounts || []}
                selectedEmail={selectedEmail}
                selectedProvider={selectedProvider}
                onChangeSelectedAction={(email, provider) => {
                    setSelectedEmail(email);
                    setSelectedProvider(provider);
                }}
                planIsFree={plan?.current_plan === "free"}
                scanCreditsRemaining={plan?.current_plan === "buster" ? (plan?.scan_credits_remaining ?? 0) : undefined}
                isConnecting={isConnecting}
                onStartConnectAction={() => setIsConnecting(true)}
                onSweepAction={onSweep}
                onScanAllAction={onScanAll}
                inboxCount={totalAccountsCount}
                onCancelAction={() => onCancelSweep.mutate()}
                isCancelling={isCancelling}
            />

            <ScanFeedbackPrompt sweepId={completedSweep?.id ?? null} servicesFound={completedSweep?.servicesFound ?? 0} />
        </>
    );
}

/** A failed scan whose fix is reconnecting the inbox (expired or revoked access). */
function isReconnectError(message: string | null | undefined): boolean {
    const m = message?.toLowerCase() ?? "";
    return ["token", "expired", "revoked", "oauth", "reconnect", "permission"].some((w) => m.includes(w));
}

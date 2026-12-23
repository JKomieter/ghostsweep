"use client";

import React, { useState } from "react";
import Link from "next/link";
import ServiceLogo from "@/components/service-logo";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import {
    ArrowLeft,
    ExternalLink,
    Copy,
    Bookmark,
    BookmarkCheck,
    Trash2,
    Clock,
    Mail,
    Calendar,
    Globe,
    AlertTriangle,
    CheckCircle2,
    UserX,
    Inbox,
    RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { useMarkDeleted } from "./use_mark_deleted";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { Panel, Pill, DetailList, EmptyState } from "@/components/app/surface";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

import { formatDate } from "@/utils/format_date";
import DeletionEmailModal from "./deletion_email_modal";
import ReportPlaybookDialog from "./report_playbook_dialog";
import DeletionRouteChip from "./deletion_route_chip";
import { DELETION_ROUTE_LABELS, type DeletionRoute } from "@/lib/deletion-route";
import DeletionRequestCard, { type DeletionRequestDetails } from "../deletion_requests/deletion_request_card";
import { emailDeadEnd } from "@/lib/deletion-status";
import type { EmailTrust } from "@/lib/playbook-trust";
import { usePaywall, UpgradeRequiredError, throwIfUpgradeRequired } from "../upgrade_paywall";
import SendRequestsDialog from "../deletion_requests/send_requests_dialog";
import { blocksNewRequest } from "@/lib/deletion-send-policy";

type DeletionPlaybook = {
    id: string;
    deletion_url: string | null;
    deletion_email: string | null;
    // Mirrors the deletion_method / deletion_difficulty enums in the database
    deletion_method: "email" | "link" | "manual" | null;
    deletion_difficulty: "easy" | "medium" | "hard" | null;
    steps: Array<string | { step: number; title: string; description: string }> | null;
    data_retention_notes: string | null;
    data_deletion_info: string | null;
    identity_verification_notes: string | null;
    subject_suggestion: string | null;
    confidence: number | null;
    verified_at: string | null;
    email_status: "unchecked" | "confirmed" | "bounced" | "unmonitored" | null;
    email_trust: EmailTrust | null;
    reported_by_me: boolean;
};

type DeletionRequest = DeletionRequestDetails;

type AccountDetails = {
    id: string;
    service_id: string;
    name: string;
    domain: string;
    category: string;
    logo_url: string | null;
    is_breached: boolean;
    email_count: number;
    first_seen_at: string | null;
    last_seen_at: string | null;
    status: string | null;
    email: string | null;
    email_provider: "gmail" | "outlook" | null;
    /** Added from a password manager export rather than found in a mailbox */
    from_password_manager?: boolean;
    sender_connected: boolean;
    deletion_route: DeletionRoute;
    has_paid_access: boolean;
    deletion_allowance: { kind: "monthly" | "pass" | "unlimited"; left: number | null; limit: number | null; auto_follow_up: boolean } | null;
    free_send_available: boolean;
    /** Feature flag: the v2 send flow (safety check, preview, consent, queued sends) */
    deletion_requests_v2: boolean;
    is_whitelisted: boolean;
    days_since_last_seen: number | null;
    risk_level: "high" | "medium" | "low";
    /** 0-100 and why, from the same model as the Accounts list (lib/risk-score) */
    risk_score?: number;
    risk_reasons?: string[];
    /** The breach lookup failed: is_breached is unknown, not false */
    breaches_error?: boolean;
    breaches?: Array<{
        id: string;
        breach_name: string;
        breach_date: string;
        description?: string;
        data_classes?: string[];
        email?: string | null;
    }>;
    playbook?: DeletionPlaybook | null;
    deletion_request?: DeletionRequest | null;
};

type Props = {
    accountId: string;
};

export default function AccountDetailsPage({ accountId }: Props) {
    const { openPaywall } = usePaywall();
    const queryClient = useQueryClient();
    const [emailModalOpen, setEmailModalOpen] = useState(false);
    const [sendDialogOpen, setSendDialogOpen] = useState(false);

    // Fetch account details
    const { data: account, status } = useQuery<AccountDetails>({
        queryKey: ["account_details", accountId],
        queryFn: async () => {
            const res = await fetch(`/api/dashboard/accounts/${accountId}`);
            if (!res.ok) throw new Error("Failed to fetch account details");
            return res.json();
        },
        enabled: !!accountId,
    });

    // Toggle whitelist mutation
    const toggleWhitelist = useMutation({
        mutationFn: async (isWhitelisted: boolean) => {
            const res = await fetch("/api/dashboard/accounts", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ids: [accountId], is_whitelisted: isWhitelisted }),
            });
            if (!res.ok) throw new Error("Couldn't update Keep");
            return res.json();
        },
        onSuccess: () => {
            toast.success(account?.is_whitelisted ? "No longer kept" : "Kept. We won't suggest deleting it.");
            queryClient.invalidateQueries({ queryKey: ["account_details", accountId] });
            queryClient.invalidateQueries({ queryKey: ["accounts"] });
        },
        onError: () => toast.error("Failed to update status"),
    });

    // "I've deleted this" (with Undo toast) and restore
    const { markDeleted: markAsDeleted, restore: restoreAccount } = useMarkDeleted({
        extraInvalidate: [["account_details", accountId]],
    });

    // Permanently delete account mutation
    const permanentlyDelete = useMutation({
        mutationFn: async () => {
            const res = await fetch(`/api/dashboard/accounts?id=${accountId}`, {
                method: "DELETE",
            });
            throwIfUpgradeRequired(res);
            if (!res.ok) throw new Error("Failed to permanently delete account");
            return res.json();
        },
        onSuccess: () => {
            toast.success("Removed from your list");
            queryClient.invalidateQueries({ queryKey: ["accounts"] });
            window.location.href = "/dashboard/accounts";
        },
        onError: (err: Error) => {
            if (err instanceof UpgradeRequiredError) return openPaywall("accounts");
            toast.error("Failed to delete account");
        },
    });

    const copyDomain = async () => {
        if (!account?.domain) return;
        try {
            await navigator.clipboard.writeText(account.domain);
            toast.success("Copied", { description: account.domain });
        } catch {
            toast.error("Failed to copy");
        }
    };

    // "Not mine" / "This is my site": off the list for good, and remembered for later scans and imports
    const hideAccount = useMutation({
        mutationFn: async (reason: "not_mine" | "my_site") => {
            const res = await fetch("/api/excluded_domains", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ user_service_id: accountId, reason }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Couldn't hide this account");
            return data as { domain: string; reason: string };
        },
        onSuccess: (r) => {
            toast.success(r.reason === "my_site" ? `${r.domain} marked as your site` : `${r.domain} marked as not yours`, {
                description: "It's off your list and won't come back in later scans or imports. Undo it in Settings.",
            });
            queryClient.invalidateQueries({ queryKey: ["accounts"] });
            queryClient.invalidateQueries({ queryKey: ["excluded_domains"] });
            window.location.href = "/dashboard/accounts";
        },
        onError: (err: Error) => toast.error(err.message),
    });

    if (status === "pending") {
        return (
            <SkeletonGroup label="Loading account" className="min-h-[400px] space-y-8">
                <Skeleton className="h-4 w-24" />
                <div className="flex items-center gap-5">
                    <Skeleton className="h-16 w-16 rounded-xl" />
                    <div className="flex-1 space-y-3">
                        <Skeleton className="h-8 w-56" />
                        <Skeleton className="h-4 w-40" />
                    </div>
                </div>
                <div className="space-y-4 rounded-xl border border-border bg-card p-6 sm:p-8">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-7 w-72 max-w-full" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-2/3" />
                </div>
                <div className="space-y-3 rounded-xl border border-border bg-card p-6">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-4/5" />
                </div>
            </SkeletonGroup>
        );
    }

    if (status === "error" || !account) {
        return (
            <Panel>
                <EmptyState
                    icon={<AlertTriangle className="h-5 w-5" />}
                    title="We couldn't load this account"
                    body="It may have been removed, or the connection dropped. Try again from your accounts."
                    action={
                        <Link href="/dashboard/accounts">
                            <Button variant="outline">Back to accounts</Button>
                        </Link>
                    }
                />
            </Panel>
        );
    }

    const isDeleted = account.status === "deleted";
    const request = account.deletion_request ?? null;
    const completed = request?.status === "completed" || isDeleted;
    const unusedYears = account.days_since_last_seen && account.days_since_last_seen > 365 ? Math.floor(account.days_since_last_seen / 365) : 0;
    const reasons = account.risk_reasons ?? [];
    const playbook = account.playbook ?? null;

    // What GhostSweep can do from here, most direct first
    const canSendV2 =
        account.deletion_requests_v2 &&
        account.deletion_route === "send" &&
        account.sender_connected &&
        !blocksNewRequest(request) &&
        !emailDeadEnd(request);
    const canEmailModal =
        !!playbook?.deletion_email &&
        !(account.deletion_requests_v2 && account.deletion_route === "send" && account.sender_connected) &&
        playbook.email_trust !== "dead" &&
        !blocksNewRequest(request) &&
        !emailDeadEnd(request);
    const deletionUrl = playbook?.deletion_url ?? null;

    const verdict = completed
        ? { eyebrow: "Done", title: "You've deleted this account", body: "It no longer counts against your Privacy Score.", tone: "success" as const }
        : request
            ? { eyebrow: "In progress", title: "Your deletion request is under way", body: `We'll keep tracking ${account.name}'s reply below.`, tone: "default" as const }
            : account.is_whitelisted
                ? { eyebrow: "Kept", title: "You're keeping this account", body: "We won't suggest deleting it. You can change that any time.", tone: "default" as const }
                : account.is_breached
                    ? { eyebrow: "Breached", title: "Your data was exposed in a breach", body: "Change your password now. If you don't use this account, delete it.", tone: "danger" as const }
                    : unusedYears
                        ? { eyebrow: "Unused", title: `You haven't used this in ${unusedYears} ${unusedYears === 1 ? "year" : "years"}`, body: "Accounts you've forgotten still hold your data. Deleting it is the safest move.", tone: "warning" as const }
                        : { eyebrow: account.risk_level === "high" ? "High risk" : account.risk_level === "medium" ? "Medium risk" : "Low risk", title: account.risk_level === "low" ? "This account looks fine" : "Worth a look", body: account.risk_level === "low" ? "Nothing urgent. Delete it if you no longer need it." : "Delete it if you don't use it anymore.", tone: "default" as const };

    const verdictText = { success: "text-primary", danger: "text-red-700 dark:text-red-400", warning: "text-amber-800 dark:text-amber-400", default: "text-foreground/55" }[verdict.tone];

    const markDeletedDialog = (trigger: React.ReactNode) => (
        <AlertDialog>
            <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Have you closed this account?</AlertDialogTitle>
                    <AlertDialogDescription>
                        GhostSweep doesn&apos;t delete it for you. Only mark it as deleted once you&apos;ve closed your account on {account.name}&apos;s website.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Not yet</AlertDialogCancel>
                    <AlertDialogAction onClick={() => markAsDeleted.mutate([accountId])}>
                        {markAsDeleted.isPending ? <Spinner className="h-4 w-4" /> : "Yes, I've closed it"}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );

    const steps = playbook?.steps && playbook.steps.length > 0
        ? playbook.steps.map((step, index) =>
            typeof step === "string"
                ? { n: index + 1, title: null as string | null, body: step }
                : { n: step.step || index + 1, title: step.title, body: step.description })
        : [
            { n: 1, title: "Sign in on their website", body: `Go to ${account.name}'s website and log into your account.` },
            { n: 2, title: "Find account settings", body: "Open your account or privacy settings. Look for \"Delete account\", \"Close account\" or \"Deactivate\"." },
            { n: 3, title: "Request deletion", body: "Follow their process. You may need to confirm by email." },
        ];

    return (
        <div className="w-full space-y-8">
            <Link href="/dashboard/accounts" className="inline-flex items-center gap-1.5 text-sm text-foreground/55 transition-colors hover:text-foreground">
                <ArrowLeft className="h-4 w-4" />
                Accounts
            </Link>

            {/* Header */}
            <header className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-5">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                        <ServiceLogo src={account.logo_url} domain={account.domain} name={account.name} fallbackClassName="text-foreground/55 text-2xl font-semibold" />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                        <h1 className="truncate text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{account.name}</h1>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-foreground/55">
                            {account.domain && (
                                <button onClick={copyDomain} className="inline-flex items-center gap-1 transition-colors hover:text-foreground" title="Copy">
                                    {account.domain}
                                    <Copy className="h-3 w-3" />
                                </button>
                            )}
                            {account.category && (
                                <>
                                    <span aria-hidden>·</span>
                                    <span>{account.category}</span>
                                </>
                            )}
                        </div>
                    </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    {account.domain && (
                        <Button variant="outline" className="gap-2 bg-card" onClick={() => window.open(`https://${account.domain}`, "_blank", "noopener,noreferrer")}>
                            <ExternalLink className="h-4 w-4" />
                            Visit site
                        </Button>
                    )}
                    <Button
                        variant="outline"
                        className={`gap-2 bg-card ${account.is_whitelisted ? "border-primary/40 text-primary" : ""}`}
                        onClick={() => toggleWhitelist.mutate(!account.is_whitelisted)}
                        disabled={toggleWhitelist.isPending}
                        title={account.is_whitelisted ? "Kept: we won't suggest deleting it" : "Keep: we won't suggest deleting it"}
                    >
                        {toggleWhitelist.isPending ? <Spinner className="h-4 w-4" /> : account.is_whitelisted ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                        {account.is_whitelisted ? "Kept" : "Keep"}
                    </Button>
                </div>
            </header>

            {/* Verdict: where this account stands and the one thing to do next */}
            <Panel tone={verdict.tone}>
                <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
                    <div className="min-w-0 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className={`text-xs font-medium uppercase tracking-[0.12em] ${verdictText}`}>{verdict.eyebrow}</span>
                            {!completed && !request && (
                                <Pill tone={account.risk_level === "high" ? "danger" : account.risk_level === "medium" ? "warning" : "neutral"}>
                                    <span className="capitalize">{account.risk_level}</span>&nbsp;risk
                                </Pill>
                            )}
                        </div>
                        <h2 className="text-2xl font-semibold tracking-tight text-foreground">{verdict.title}</h2>
                        <p className="max-w-xl text-foreground/60">{verdict.body}</p>
                        {!completed && reasons.length > 0 && (
                            <ul className="space-y-1.5 pt-1">
                                {reasons.slice(0, 3).map((r) => (
                                    <li key={r} className="flex items-start gap-2 text-sm text-foreground/70">
                                        <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-foreground/40" aria-hidden />
                                        {r}
                                    </li>
                                ))}
                            </ul>
                        )}
                        {account.breaches_error && (
                            <p className="text-sm text-amber-800 dark:text-amber-400">We couldn&apos;t check this account&apos;s breaches right now. Reload to try again.</p>
                        )}
                    </div>
                    {!completed && !request && (
                        <div className="flex shrink-0 flex-col gap-2 sm:flex-row md:flex-col">
                            {canSendV2 ? (
                                <Button size="lg" className="gap-2" onClick={() => setSendDialogOpen(true)}>
                                    <Mail className="h-4 w-4" />
                                    Send deletion request
                                </Button>
                            ) : deletionUrl ? (
                                <Button size="lg" className="gap-2" onClick={() => window.open(deletionUrl, "_blank", "noopener,noreferrer")}>
                                    <ExternalLink className="h-4 w-4" />
                                    Open deletion page
                                </Button>
                            ) : canEmailModal ? (
                                <Button size="lg" className="gap-2" onClick={() => setEmailModalOpen(true)}>
                                    <Mail className="h-4 w-4" />
                                    Write deletion email
                                </Button>
                            ) : (
                                <Button size="lg" className="gap-2" onClick={() => document.getElementById("how-to-delete")?.scrollIntoView({ behavior: "smooth" })}>
                                    See how to delete
                                </Button>
                            )}
                            {markDeletedDialog(
                                <Button size="lg" variant="ghost" className="gap-2 text-foreground/70">
                                    I&apos;ve deleted it
                                </Button>,
                            )}
                        </div>
                    )}
                    {isDeleted && (
                        <Button variant="outline" className="shrink-0 gap-2 bg-card" onClick={() => restoreAccount.mutate([accountId])} disabled={restoreAccount.isPending}>
                            {restoreAccount.isPending ? <Spinner className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
                            Restore
                        </Button>
                    )}
                </div>
            </Panel>

            {/* A request that's under way: its status, replies and follow-ups */}
            {request && (
                <DeletionRequestCard request={request} serviceName={account.name} deletionUrl={deletionUrl} />
            )}

            {/* How to delete */}
            {!completed && (
                <Panel id="how-to-delete" title="How to delete it" description={DELETION_ROUTE_LABELS[account.deletion_route].title}>
                    <div className="space-y-6">
                        <div className="flex flex-wrap items-center gap-2">
                            <DeletionRouteChip route={account.deletion_route} />
                            {playbook?.deletion_difficulty && (
                                <Pill tone={playbook.deletion_difficulty === "easy" ? "success" : playbook.deletion_difficulty === "medium" ? "warning" : "danger"}>
                                    {playbook.deletion_difficulty === "easy" ? "Easy" : playbook.deletion_difficulty === "medium" ? "Takes a few steps" : "Hard"}
                                </Pill>
                            )}
                            {(playbook?.verified_at || playbook?.email_status === "confirmed") && (
                                <Pill tone="success" icon={<CheckCircle2 className="h-3 w-3" />}>Verified</Pill>
                            )}
                        </div>

                        <p className="max-w-2xl text-sm leading-relaxed text-foreground/65">
                            {DELETION_ROUTE_LABELS[account.deletion_route].description}
                            {account.deletion_route === "send" && account.deletion_requests_v2 && (
                                <>
                                    {" "}GhostSweep sends it from your {account.email_provider === "outlook" ? "Outlook" : "Gmail"} and tracks the reply. {account.name} does the deletion.
                                    {account.deletion_allowance?.kind === "monthly" &&
                                        ` Free accounts get ${account.deletion_allowance.limit} requests a month; you have ${account.deletion_allowance.left} left.`}
                                    {account.deletion_allowance?.kind === "pass" &&
                                        ` Your Buster Pass has ${account.deletion_allowance.left} of ${account.deletion_allowance.limit} requests left.`}
                                    {account.deletion_allowance?.auto_follow_up && " If they don't confirm in time, Pro follows up for you automatically."}
                                </>
                            )}
                        </p>
                        {account.deletion_route === "send" && !account.deletion_requests_v2 && account.free_send_available && (
                            <p className="text-sm font-medium text-primary">Your first request is on us. We&apos;ll send it from your Gmail and follow up until they answer.</p>
                        )}
                        {account.deletion_route === "send" && !account.deletion_requests_v2 && !account.has_paid_access && !account.free_send_available && (
                            <p className="text-sm text-foreground/60">You&apos;ve used your free request. Buster and Pro send the rest for you, with follow-ups. You can still copy the request and send it yourself.</p>
                        )}
                        {account.deletion_route === "send" && !account.deletion_requests_v2 && account.has_paid_access && !account.sender_connected && (
                            <p className="text-sm text-foreground/60">Connect the Gmail account this was found in to send it from there.</p>
                        )}

                        {(deletionUrl || canSendV2 || canEmailModal) && (
                            <div className="flex flex-wrap gap-2">
                                {canSendV2 && (
                                    <Button className="gap-2" onClick={() => setSendDialogOpen(true)}>
                                        <Mail className="h-4 w-4" />
                                        Send deletion request
                                    </Button>
                                )}
                                {deletionUrl && (
                                    <Button variant="outline" className="gap-2 bg-card" onClick={() => window.open(deletionUrl, "_blank", "noopener,noreferrer")}>
                                        <ExternalLink className="h-4 w-4" />
                                        Open deletion page
                                    </Button>
                                )}
                                {canEmailModal && (
                                    <Button variant="outline" className="gap-2 bg-card" onClick={() => setEmailModalOpen(true)}>
                                        <Mail className="h-4 w-4" />
                                        Send deletion email
                                    </Button>
                                )}
                            </div>
                        )}

                        <ol className="relative space-y-5 border-l border-border pl-6">
                            {steps.map((st) => (
                                <li key={st.n} className="relative">
                                    <span className="absolute -left-[37px] flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-xs font-semibold tabular-nums text-foreground/70">
                                        {st.n}
                                    </span>
                                    {st.title && <p className="font-medium text-foreground">{st.title}</p>}
                                    <p className={`text-sm leading-relaxed ${st.title ? "mt-0.5 text-foreground/60" : "text-foreground/80"}`}>{st.body}</p>
                                </li>
                            ))}
                            <li className="relative">
                                <span className="absolute -left-[37px] flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                </span>
                                <p className="font-medium text-foreground">Mark it deleted</p>
                                <p className="mt-0.5 text-sm text-foreground/60">Once it&apos;s closed, tell us so your score and progress update.</p>
                                {markDeletedDialog(
                                    <Button variant="outline" size="sm" className="mt-3 gap-2 bg-card">
                                        <CheckCircle2 className="h-4 w-4" />
                                        I&apos;ve deleted this account
                                    </Button>,
                                )}
                            </li>
                        </ol>

                        {(playbook?.data_retention_notes || playbook?.identity_verification_notes) && (
                            <div className="grid gap-3 sm:grid-cols-2">
                                {playbook?.data_retention_notes && (
                                    <div className="rounded-lg bg-amber-500/[0.06] p-4 ring-1 ring-inset ring-amber-500/20">
                                        <p className="text-sm font-medium text-amber-800 dark:text-amber-400">What they keep</p>
                                        <p className="mt-1 text-sm leading-relaxed text-foreground/70">{playbook.data_retention_notes}</p>
                                    </div>
                                )}
                                {playbook?.identity_verification_notes && (
                                    <div className="rounded-lg bg-foreground/[0.03] p-4 ring-1 ring-inset ring-border">
                                        <p className="text-sm font-medium text-foreground">Proving it&apos;s you</p>
                                        <p className="mt-1 text-sm leading-relaxed text-foreground/70">{playbook.identity_verification_notes}</p>
                                    </div>
                                )}
                            </div>
                        )}

                        {playbook && (
                            <ReportPlaybookDialog accountId={account.id} serviceName={account.name || account.domain} reported={playbook.reported_by_me} />
                        )}
                    </div>
                </Panel>
            )}

            {/* Breaches */}
            {account.is_breached && (
                <Panel tone="danger" title="Data breaches" description="Where your data from this account was exposed" flush>
                    {account.breaches && account.breaches.length > 0 ? (
                        <ul className="divide-y divide-border">
                            {account.breaches.map((breach) => (
                                <li key={breach.id} className="space-y-2 px-5 py-4 sm:px-6">
                                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                                        <p className="font-medium text-foreground">{breach.breach_name}</p>
                                        <span className="text-sm tabular-nums text-foreground/50">{formatDate(breach.breach_date)}</span>
                                    </div>
                                    {breach.email && <p className="text-xs text-foreground/50">Your account: {breach.email}</p>}
                                    {breach.data_classes && breach.data_classes.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5">
                                            {breach.data_classes.map((d) => (
                                                <Pill key={d} tone="danger">{d}</Pill>
                                            ))}
                                        </div>
                                    )}
                                    {breach.description && <p className="text-sm leading-relaxed text-foreground/60">{breach.description}</p>}
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="px-5 py-4 text-sm text-foreground/60 sm:px-6">This account was found in a breach, but the details aren&apos;t available. Change your password for this service.</p>
                    )}
                    <div className="border-t border-border bg-foreground/[0.015] px-5 py-4 sm:px-6">
                        <p className="mb-2 text-sm font-medium text-foreground">What to do</p>
                        <ul className="grid gap-1.5 text-sm text-foreground/70 sm:grid-cols-2">
                            {[`Change your password on ${account.name}`, "Turn on two-factor sign-in if offered", "Change it anywhere you reused it", "Delete the account if you don't need it"].map((t) => (
                                <li key={t} className="flex items-start gap-2">
                                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-foreground/35" />
                                    {t}
                                </li>
                            ))}
                        </ul>
                    </div>
                </Panel>
            )}

            {/* Details */}
            <Panel title="Details" flush>
                <DetailList
                    items={[
                        { icon: <Inbox className="h-4 w-4" />, label: "Inbox", value: account.email || "Unknown" },
                        { icon: <Calendar className="h-4 w-4" />, label: "First email", value: account.first_seen_at ? formatDate(account.first_seen_at) : "Unknown" },
                        { icon: <Clock className="h-4 w-4" />, label: "Last email", value: account.last_seen_at ? formatDate(account.last_seen_at) : "Unknown" },
                        {
                            icon: <Mail className="h-4 w-4" />,
                            label: "Emails from them",
                            value: account.from_password_manager && !account.email_count ? "From your password manager" : account.email_count.toLocaleString(),
                        },
                    ]}
                />
            </Panel>

            {/* Less common actions */}
            <Panel title="Something not right?" flush>
                <div className="divide-y divide-border">
                    <button
                        type="button"
                        onClick={() => hideAccount.mutate("my_site")}
                        disabled={hideAccount.isPending}
                        className="flex w-full items-center gap-3 px-5 py-3.5 text-left text-sm transition-colors hover:bg-foreground/[0.02] disabled:opacity-50 sm:px-6"
                    >
                        <Globe className="h-4 w-4 text-foreground/40" />
                        <span className="flex-1">
                            <span className="font-medium text-foreground">This is my own site</span>
                            <span className="block text-foreground/55">A website you or your family run, not an account to delete.</span>
                        </span>
                    </button>
                    {account.from_password_manager && (
                        <button
                            type="button"
                            onClick={() => hideAccount.mutate("not_mine")}
                            disabled={hideAccount.isPending}
                            className="flex w-full items-center gap-3 px-5 py-3.5 text-left text-sm transition-colors hover:bg-foreground/[0.02] disabled:opacity-50 sm:px-6"
                        >
                            <UserX className="h-4 w-4 text-foreground/40" />
                            <span className="flex-1">
                                <span className="font-medium text-foreground">Not mine</span>
                                <span className="block text-foreground/55">Someone else&apos;s login saved in your password manager.</span>
                            </span>
                        </button>
                    )}
                    {isDeleted && (
                        <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <button type="button" className="flex w-full items-center gap-3 px-5 py-3.5 text-left text-sm text-red-700 transition-colors hover:bg-red-500/[0.03] dark:text-red-400 sm:px-6">
                                    <Trash2 className="h-4 w-4" />
                                    <span className="flex-1 font-medium">Remove from GhostSweep</span>
                                </button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                    <AlertDialogTitle>Remove {account.name} from GhostSweep?</AlertDialogTitle>
                                    <AlertDialogDescription>It disappears from your dashboard for good. This can&apos;t be undone.</AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                    <AlertDialogAction onClick={() => permanentlyDelete.mutate()} className="bg-red-600 hover:bg-red-700">
                                        {permanentlyDelete.isPending ? <Spinner className="h-4 w-4" /> : "Remove"}
                                    </AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>
                    )}
                </div>
            </Panel>

            {/* v2: safety check, preview and consent before GhostSweep sends */}
            {sendDialogOpen && <SendRequestsDialog open={sendDialogOpen} onOpenChange={setSendDialogOpen} userServiceIds={[account.id]} />}

            <DeletionEmailModal
                open={emailModalOpen}
                onOpenChange={setEmailModalOpen}
                accountId={account.id}
                serviceName={account.name}
                domain={account.domain}
                category={account.category}
                isBreached={account.is_breached}
                userEmail={account.email}
                emailProvider={account.email_provider}
                senderConnected={account.sender_connected}
                freeSendAvailable={account.free_send_available}
                playbook={account.playbook ?? null}
            />
        </div>
    );
}

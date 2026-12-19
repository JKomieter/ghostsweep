"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import ServiceLogo from "@/components/service-logo";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { 
    ArrowLeft, 
    ExternalLink, 
    Copy, 
    ShieldAlert, 
    ShieldCheck,
    Trash2, 
    Clock, 
    Mail,
    Calendar,
    Globe,
    Tag,
    AlertTriangle,
    CheckCircle2,
    UserX
} from "lucide-react";
import { toast } from "sonner";
import { useMarkDeleted } from "./use_mark_deleted";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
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
    const [activeTab, setActiveTab] = useState("overview");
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
            toast.success(account?.is_whitelisted ? "Removed from trusted list" : "Added to trusted list");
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
            toast.success("Account permanently deleted");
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

    // The shared risk model's level (breaches, data type, category, last used), as on the Accounts list
    const riskColor = useMemo(() => {
        if (account?.risk_level === "high") return "text-red-600 dark:text-red-400";
        if (account?.risk_level === "medium") return "text-amber-700 dark:text-amber-400";
        return "text-emerald-600 dark:text-emerald-400";
    }, [account]);

    const riskLabel = useMemo(() => {
        const level = account?.risk_level === "high" ? "High risk" : account?.risk_level === "medium" ? "Medium risk" : "Low risk";
        return account?.risk_reasons?.[0] ? `${level}: ${account.risk_reasons[0]}` : level;
    }, [account]);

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
            <SkeletonGroup label="Loading account" className="space-y-6 min-h-[400px]">
                <div className="flex items-center gap-4">
                    <Skeleton className="h-14 w-14 rounded-lg" />
                    <div className="space-y-2.5 flex-1">
                        <Skeleton className="h-6 w-48" />
                        <Skeleton className="h-3.5 w-32" />
                    </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                    {Array.from({ length: 3 }).map((_, i) => (
                        <div key={i} className="rounded-lg border border-foreground/10 bg-card p-5 space-y-3">
                            <Skeleton className="h-3 w-20" />
                            <Skeleton className="h-6 w-28" />
                        </div>
                    ))}
                </div>
                <div className="rounded-lg border border-foreground/10 bg-card p-6 space-y-3">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3.5 w-full" />
                    <Skeleton className="h-3.5 w-4/5" />
                    <Skeleton className="h-3.5 w-2/3" />
                </div>
            </SkeletonGroup>
        );
    }

    if (status === "error" || !account) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[400px] gap-4">
                <AlertTriangle className="h-12 w-12 text-red-600 dark:text-red-400" />
                <p className="text-foreground/60">Failed to load account details</p>
                <Link href="/dashboard/accounts">
                    <Button variant="outline">Back to Accounts</Button>
                </Link>
            </div>
        );
    }

    const isDeleted = account.status === "deleted";

    return (
        <div className="w-full space-y-6">
            {/* Header */}
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div className="flex items-start gap-4">
                    <Link href="/dashboard/accounts" className="shrink-0">
                        <Button variant="ghost" size="sm" className="gap-2 px-2 border border-foreground/10 bg-card hover:border-foreground/20 hover:bg-foreground/[0.03]">
                            <ArrowLeft className="h-4 w-4" />
                            <span className="hidden sm:inline text-sm">Back</span>
                        </Button>
                    </Link>

                    {/* Logo */}
                    <div className="relative h-14 w-14 overflow-hidden rounded-lg border border-foreground/10 bg-foreground/5 shrink-0 flex items-center justify-center">
                        <ServiceLogo
                            src={account.logo_url}
                            domain={account.domain}
                            name={account.name}
                            fallbackClassName="text-foreground/55 text-xl font-bold"
                        />
                    </div>

                    <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="text-2xl font-semibold text-foreground truncate">
                                {account.name}
                            </h1>
                            {account.is_breached && (
                                <Badge variant="destructive" className="gap-1">
                                    <ShieldAlert className="h-3 w-3" />
                                    Breached
                                </Badge>
                            )}
                            {account.is_whitelisted && (
                                <Badge className="gap-1 bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                                    <ShieldCheck className="h-3 w-3" />
                                    Kept
                                </Badge>
                            )}
                            {isDeleted && (
                                <Badge variant="secondary" className="gap-1">
                                    <Trash2 className="h-3 w-3" />
                                    Deleted
                                </Badge>
                            )}
                        </div>

                        <div className="flex items-center gap-3 text-sm text-foreground/50">
                            {account.domain && (
                                <button
                                    onClick={copyDomain}
                                    className="flex items-center gap-1 hover:text-foreground/80 transition-colors"
                                >
                                    <Globe className="h-3.5 w-3.5" />
                                    {account.domain}
                                    <Copy className="h-3 w-3 ml-1" />
                                </button>
                            )}
                            {account.category && (
                                <span className="flex items-center gap-1">
                                    <Tag className="h-3.5 w-3.5" />
                                    {account.category}
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2">
                    {account.domain && (
                        <Button
                            variant="outline"
                            size="sm"
                            className="gap-2"
                            onClick={() => window.open(`https://${account.domain}`, "_blank")}
                        >
                            <ExternalLink className="h-4 w-4" />
                            Visit Site
                        </Button>
                    )}
                    <Button
                        variant="outline"
                        size="sm"
                        className={account.is_whitelisted ? "text-emerald-600 dark:text-emerald-400 border-emerald-500/30" : ""}
                        onClick={() => toggleWhitelist.mutate(!account.is_whitelisted)}
                        disabled={toggleWhitelist.isPending}
                    >
                        {toggleWhitelist.isPending ? (
                            <Spinner className="h-4 w-4" />
                        ) : account.is_whitelisted ? (
                            <>
                                <ShieldCheck className="h-4 w-4 mr-2" />
                                Kept
                            </>
                        ) : (
                            <>
                                <ShieldCheck className="h-4 w-4 mr-2" />
                                Keep
                            </>
                        )}
                    </Button>
                </div>
            </div>

            {/* Risk Status Banner */}
            <Card className="border-foreground/10 bg-card">
                <CardContent className="py-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            {account.is_breached ? (
                                <ShieldAlert className={`h-8 w-8 ${riskColor}`} />
                            ) : account.days_since_last_seen && account.days_since_last_seen > 365 ? (
                                <Clock className={`h-8 w-8 ${riskColor}`} />
                            ) : (
                                <CheckCircle2 className={`h-8 w-8 ${riskColor}`} />
                            )}
                            <div>
                                <p className={`font-medium ${riskColor}`}>{riskLabel}</p>
                                <p className="text-sm text-foreground/50">
                                    {account.is_breached
                                        ? "This account was found in a data breach. Consider changing your password or deleting the account."
                                        : account.days_since_last_seen && account.days_since_last_seen > 365
                                        ? `No activity in ${Math.floor(account.days_since_last_seen / 365)} year(s). Consider deleting if unused.`
                                        : "This account appears to be in good standing."}
                                </p>
                                {account.breaches_error && (
                                    <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
                                        Couldn&apos;t check this account&apos;s breaches right now. Reload to try again.
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Tabs */}
            <Tabs value={activeTab} onValueChange={setActiveTab}>
                <TabsList className="bg-transparent border-b border-foreground/10 w-full justify-start">
                    <TabsTrigger
                        value="overview"
                        className="data-[state=active]:bg-transparent data-[state=active]:border-b-2 data-[state=active]:border-foreground data-[state=active]:text-foreground text-foreground/60 rounded-none"
                    >
                        Overview
                    </TabsTrigger>
                    <TabsTrigger
                        value="deletion"
                        className="data-[state=active]:bg-transparent data-[state=active]:border-b-2 data-[state=active]:border-foreground data-[state=active]:text-foreground text-foreground/60 rounded-none"
                    >
                        Deletion
                    </TabsTrigger>
                    {account.is_breached && (
                        <TabsTrigger
                            value="breaches"
                            className="data-[state=active]:bg-transparent data-[state=active]:border-b-2 data-[state=active]:border-foreground data-[state=active]:text-foreground text-foreground/60 rounded-none"
                        >
                            Breaches
                        </TabsTrigger>
                    )}
                </TabsList>

                {/* Overview Tab */}
                <TabsContent value="overview" className="space-y-6 mt-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Account Info */}
                        <Card className="border-foreground/10 bg-card">
                            <CardHeader>
                                <CardTitle className="text-lg">Account Information</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="flex justify-between items-center">
                                    <span className="text-foreground/50 flex items-center gap-2">
                                        <Mail className="h-4 w-4" />
                                        Email
                                    </span>
                                    <span className="text-foreground">{account.email || "Unknown"}</span>
                                </div>
                                <Separator className="bg-foreground/5" />
                                <div className="flex justify-between items-center">
                                    <span className="text-foreground/50 flex items-center gap-2">
                                        <Calendar className="h-4 w-4" />
                                        First Seen
                                    </span>
                                    <span className="text-foreground">
                                        {account.first_seen_at ? formatDate(account.first_seen_at) : "Unknown"}
                                    </span>
                                </div>
                                <Separator className="bg-foreground/5" />
                                <div className="flex justify-between items-center">
                                    <span className="text-foreground/50 flex items-center gap-2">
                                        <Clock className="h-4 w-4" />
                                        Last Seen
                                    </span>
                                    <span className="text-foreground">
                                        {account.last_seen_at ? formatDate(account.last_seen_at) : "Unknown"}
                                    </span>
                                </div>
                                <Separator className="bg-foreground/5" />
                                <div className="flex justify-between items-center">
                                    <span className="text-foreground/50">Email Count</span>
                                    <span className="text-foreground">
                                        {account.from_password_manager && !account.email_count
                                            ? "Found in your password manager"
                                            : `${account.email_count} emails`}
                                    </span>
                                </div>
                            </CardContent>
                        </Card>

                        {/* Quick Actions */}
                        <Card className="border-foreground/10 bg-card">
                            <CardHeader>
                                <CardTitle className="text-lg">Quick Actions</CardTitle>
                                <CardDescription>Manage this account</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                {account.domain && (
                                    <Button
                                        variant="outline"
                                        className="w-full justify-start gap-2"
                                        onClick={() => window.open(`https://${account.domain}`, "_blank")}
                                    >
                                        <ExternalLink className="h-4 w-4" />
                                        Visit {account.name}
                                    </Button>
                                )}
                                <Button
                                    variant="outline"
                                    className={`w-full justify-start gap-2 ${account.is_whitelisted ? "text-emerald-600 dark:text-emerald-400" : ""}`}
                                    onClick={() => toggleWhitelist.mutate(!account.is_whitelisted)}
                                    disabled={toggleWhitelist.isPending}
                                >
                                    <ShieldCheck className="h-4 w-4" />
                                    {account.is_whitelisted ? "Stop keeping" : "Keep this account"}
                                </Button>
                                <Button
                                    variant="outline"
                                    className="w-full justify-start gap-2"
                                    onClick={() => hideAccount.mutate("my_site")}
                                    disabled={hideAccount.isPending}
                                    title="A website you or your family run, not an account to delete"
                                >
                                    <Globe className="h-4 w-4" />
                                    This is my site, not an account
                                </Button>
                                {account.from_password_manager && (
                                    <Button
                                        variant="outline"
                                        className="w-full justify-start gap-2"
                                        onClick={() => hideAccount.mutate("not_mine")}
                                        disabled={hideAccount.isPending}
                                        title="Someone else's login saved in your password manager"
                                    >
                                        <UserX className="h-4 w-4" />
                                        Not mine
                                    </Button>
                                )}
                                {!isDeleted ? (
                                    <AlertDialog>
                                        <AlertDialogTrigger asChild>
                                            <Button variant="destructive" className="w-full justify-start gap-2">
                                                <Trash2 className="h-4 w-4" />
                                                I&apos;ve deleted this
                                            </Button>
                                        </AlertDialogTrigger>
                                        <AlertDialogContent className="bg-card border-foreground/10">
                                            <AlertDialogHeader>
                                                <AlertDialogTitle>Have you closed this account?</AlertDialogTitle>
                                                <AlertDialogDescription>
                                                    GhostSweep doesn&apos;t delete it for you. Only mark it as deleted once you&apos;ve closed your account on {account.name}&apos;s website.
                                                </AlertDialogDescription>
                                            </AlertDialogHeader>
                                            <AlertDialogFooter>
                                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                <AlertDialogAction
                                                    onClick={() => markAsDeleted.mutate([accountId])}
                                                    className="bg-red-600 hover:bg-red-700"
                                                >
                                                    {markAsDeleted.isPending ? <Spinner className="h-4 w-4" /> : "Yes, I've closed it"}
                                                </AlertDialogAction>
                                            </AlertDialogFooter>
                                        </AlertDialogContent>
                                    </AlertDialog>
                                ) : (
                                    <>
                                        <Button
                                            variant="outline"
                                            className="w-full justify-start gap-2"
                                            onClick={() => restoreAccount.mutate([accountId])}
                                            disabled={restoreAccount.isPending}
                                        >
                                            {restoreAccount.isPending ? <Spinner className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                                            Restore Account
                                        </Button>
                                        <AlertDialog>
                                            <AlertDialogTrigger asChild>
                                                <Button variant="destructive" className="w-full justify-start gap-2">
                                                    <Trash2 className="h-4 w-4" />
                                                    Permanently Delete
                                                </Button>
                                            </AlertDialogTrigger>
                                            <AlertDialogContent className="bg-card border-foreground/10">
                                                <AlertDialogHeader>
                                                    <AlertDialogTitle>Permanently delete this account?</AlertDialogTitle>
                                                    <AlertDialogDescription>
                                                        This will permanently remove {account.name} from your GhostSweep dashboard. This action cannot be undone.
                                                    </AlertDialogDescription>
                                                </AlertDialogHeader>
                                                <AlertDialogFooter>
                                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                    <AlertDialogAction
                                                        onClick={() => permanentlyDelete.mutate()}
                                                        className="bg-red-600 hover:bg-red-700"
                                                    >
                                                        {permanentlyDelete.isPending ? <Spinner className="h-4 w-4" /> : "Delete Forever"}
                                                    </AlertDialogAction>
                                                </AlertDialogFooter>
                                            </AlertDialogContent>
                                        </AlertDialog>
                                    </>
                                )}
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>

                {/* Deletion Tab */}
                <TabsContent value="deletion" className="space-y-6 mt-6">
                    {account.deletion_request && (
                        <DeletionRequestCard
                            request={account.deletion_request}
                            serviceName={account.name}
                            deletionUrl={account.playbook?.deletion_url ?? null}
                        />
                    )}

                    <Card className="border-foreground/10 bg-card">
                        <CardHeader>
                            <CardTitle className="text-lg">
                                {account.deletion_request ? "Deletion Instructions" : "Delete Your Account"}
                            </CardTitle>
                            <CardDescription>
                                {account.playbook 
                                    ? `We found specific instructions for deleting your ${account.name} account`
                                    : `Follow these steps to delete your account on ${account.name}`
                                }
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            {account.deletion_request?.status === "completed" ? (
                                <div className="flex items-center gap-3 p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                                    <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                                    <div>
                                        <p className="font-medium text-emerald-600 dark:text-emerald-400">Account Deleted</p>
                                        <p className="text-sm text-foreground/60">
                                            This deletion request has been completed.
                                        </p>
                                    </div>
                                </div>
                            ) : isDeleted ? (
                                <div className="flex items-center gap-3 p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                                    <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                                    <div>
                                        <p className="font-medium text-emerald-600 dark:text-emerald-400">Account Deleted</p>
                                        <p className="text-sm text-foreground/60">
                                            You marked this account as deleted.
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    {/* How this account gets deleted, said plainly up front */}
                                    <div className="rounded-lg border border-foreground/10 bg-foreground/[0.02] p-4">
                                        <DeletionRouteChip route={account.deletion_route} />
                                        <p className="mt-2 font-medium text-foreground">
                                            {DELETION_ROUTE_LABELS[account.deletion_route].title}
                                        </p>
                                        <p className="mt-1 text-sm text-foreground/60">
                                            {DELETION_ROUTE_LABELS[account.deletion_route].description}
                                        </p>
                                        {account.deletion_route === "send" && account.deletion_requests_v2 && (
                                            <p className="mt-2 text-sm text-foreground/60">
                                                GhostSweep sends the request from your {account.email_provider === "outlook" ? "Outlook" : "Gmail"} and tracks the reply. {account.name} does the deletion.
                                                {account.deletion_allowance?.kind === "monthly" &&
                                                    ` Free accounts get ${account.deletion_allowance.limit} requests a month; you have ${account.deletion_allowance.left} left.`}
                                                {account.deletion_allowance?.kind === "pass" &&
                                                    ` Your Buster Pass has ${account.deletion_allowance.left} of ${account.deletion_allowance.limit} requests left.`}
                                                {account.deletion_allowance?.auto_follow_up && " If they don't confirm in time, Pro can follow up for you automatically."}
                                            </p>
                                        )}
                                        {account.deletion_route === "send" && !account.deletion_requests_v2 && account.free_send_available && (
                                            <p className="mt-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                                                Your first request is on us. We&apos;ll send it from your Gmail and follow up until they answer.
                                            </p>
                                        )}
                                        {account.deletion_route === "send" && !account.deletion_requests_v2 && !account.has_paid_access && !account.free_send_available && (
                                            <p className="mt-2 text-sm text-foreground/60">
                                                You&apos;ve used your free request. Buster and Pro send the rest for you, with follow-ups. You can still copy the request and send it yourself.
                                            </p>
                                        )}
                                        {account.deletion_route === "send" && !account.deletion_requests_v2 && account.has_paid_access && !account.sender_connected && (
                                            <p className="mt-2 text-sm text-foreground/60">
                                                Connect the Gmail account this was found in to send it from there.
                                            </p>
                                        )}
                                    </div>

                                    {/* Playbook info banner */}
                                    {account.playbook && (
                                        <div className="flex flex-wrap items-center gap-3 p-4 rounded-lg bg-blue-500/10 border border-blue-500/20">
                                            <Badge variant="outline" className="border-blue-500/30 text-blue-600 dark:text-blue-400">
                                                {account.playbook.deletion_method === "link" && "Self Service"}
                                                {account.playbook.deletion_method === "email" && "Email Required"}
                                                {account.playbook.deletion_method === "manual" && "Manual Process"}
                                                {!account.playbook.deletion_method && "Unknown Method"}
                                            </Badge>
                                            {account.playbook.deletion_difficulty && (
                                                <Badge variant="outline" className={`
                                                    ${account.playbook.deletion_difficulty === "easy" ? "border-emerald-500/30 text-emerald-600 dark:text-emerald-400" : ""}
                                                    ${account.playbook.deletion_difficulty === "medium" ? "border-amber-500/30 text-amber-700 dark:text-amber-400" : ""}
                                                    ${account.playbook.deletion_difficulty === "hard" ? "border-orange-500/30 text-orange-700 dark:text-orange-400" : ""}
                                                `}>
                                                    {account.playbook.deletion_difficulty === "easy" && "Easy"}
                                                    {account.playbook.deletion_difficulty === "medium" && "Medium Difficulty"}
                                                    {account.playbook.deletion_difficulty === "hard" && "Hard"}
                                                </Badge>
                                            )}
                                            {(account.playbook.verified_at || account.playbook.email_status === "confirmed") && (
                                                <Badge variant="outline" className="border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
                                                    Verified
                                                </Badge>
                                            )}
                                        </div>
                                    )}

                                    {/* Quick action buttons for playbook */}
                                    {account.playbook && (account.playbook.deletion_url || account.playbook.deletion_email) && (
                                        <div className="flex flex-wrap gap-3">
                                            {account.playbook.deletion_url && (
                                                <Button
                                                    variant="outline"
                                                    className="gap-2"
                                                    onClick={() => window.open(account.playbook!.deletion_url!, "_blank")}
                                                >
                                                    <ExternalLink className="h-4 w-4" />
                                                    Open Deletion Page
                                                </Button>
                                            )}
                                            {account.deletion_requests_v2 &&
                                                account.deletion_route === "send" &&
                                                account.sender_connected &&
                                                !blocksNewRequest(account.deletion_request) &&
                                                !emailDeadEnd(account.deletion_request) && (
                                                <Button className="gap-2" onClick={() => setSendDialogOpen(true)}>
                                                    <Mail className="h-4 w-4" />
                                                    Send deletion request
                                                </Button>
                                            )}
                                            {account.playbook.deletion_email &&
                                                !(account.deletion_requests_v2 && account.deletion_route === "send" && account.sender_connected) &&
                                                account.playbook.email_trust !== "dead" &&
                                                !blocksNewRequest(account.deletion_request) &&
                                                !emailDeadEnd(account.deletion_request) && (
                                                <Button
                                                    variant="outline"
                                                    className="gap-2"
                                                    onClick={() => setEmailModalOpen(true)}
                                                >
                                                    <Mail className="h-4 w-4" />
                                                    Send Deletion Email
                                                </Button>
                                            )}
                                        </div>
                                    )}

                                    <div className="space-y-4">
                                        {/* Use playbook steps if available, otherwise show generic steps */}
                                        {account.playbook?.steps && account.playbook.steps.length > 0 ? (
                                            <>
                                                {account.playbook.steps.map((step, index) => {
                                                    // Handle both string and object step formats
                                                    const isStringStep = typeof step === "string";
                                                    const stepNumber = isStringStep ? index + 1 : (step.step || index + 1);
                                                    const stepTitle = isStringStep ? `Step ${index + 1}` : step.title;
                                                    const stepDescription = isStringStep ? step : step.description;

                                                    return (
                                                        <div key={index} className="flex items-start gap-4 p-4 rounded-lg bg-card border border-foreground/10">
                                                            <div className="flex items-center justify-center h-8 w-8 rounded-full bg-blue-500/20 text-blue-600 dark:text-blue-400 shrink-0">
                                                                {stepNumber}
                                                            </div>
                                                            <div>
                                                                {!isStringStep && <p className="font-medium text-foreground">{stepTitle}</p>}
                                                                <p className={`text-sm ${isStringStep ? "text-foreground" : "text-foreground/60 mt-1"}`}>
                                                                    {stepDescription}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </>
                                        ) : (
                                            <>
                                                <div className="flex items-start gap-4 p-4 rounded-lg bg-card border border-foreground/10">
                                                    <div className="flex items-center justify-center h-8 w-8 rounded-full bg-blue-500/20 text-blue-600 dark:text-blue-400 shrink-0">
                                                        1
                                                    </div>
                                                    <div>
                                                        <p className="font-medium text-foreground">Visit the website</p>
                                                        <p className="text-sm text-foreground/60 mt-1">
                                                            Go to {account.name}&apos;s website and log into your account.
                                                        </p>
                                                        {account.domain && (
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                className="mt-3 gap-2"
                                                                onClick={() => window.open(`https://${account.domain}`, "_blank")}
                                                            >
                                                                <ExternalLink className="h-4 w-4" />
                                                                Open {account.domain}
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="flex items-start gap-4 p-4 rounded-lg bg-card border border-foreground/10">
                                                    <div className="flex items-center justify-center h-8 w-8 rounded-full bg-blue-500/20 text-blue-600 dark:text-blue-400 shrink-0">
                                                        2
                                                    </div>
                                                    <div>
                                                        <p className="font-medium text-foreground">Find account settings</p>
                                                        <p className="text-sm text-foreground/60 mt-1">
                                                            Navigate to your account settings or privacy settings. Look for options like &quot;Delete Account&quot;, &quot;Close Account&quot;, or &quot;Deactivate&quot;.
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="flex items-start gap-4 p-4 rounded-lg bg-card border border-foreground/10">
                                                    <div className="flex items-center justify-center h-8 w-8 rounded-full bg-blue-500/20 text-blue-600 dark:text-blue-400 shrink-0">
                                                        3
                                                    </div>
                                                    <div>
                                                        <p className="font-medium text-foreground">Request deletion</p>
                                                        <p className="text-sm text-foreground/60 mt-1">
                                                            Follow their process to delete your account. You may need to confirm via email.
                                                        </p>
                                                    </div>
                                                </div>
                                            </>
                                        )}

                                        {/* Additional playbook info */}
                                        {account.playbook?.data_retention_notes && (
                                            <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/20">
                                                <p className="font-medium text-amber-700 dark:text-amber-400 mb-1">Data Retention</p>
                                                <p className="text-sm text-foreground/70">{account.playbook.data_retention_notes}</p>
                                            </div>
                                        )}

                                        {account.playbook?.identity_verification_notes && (
                                            <div className="p-4 rounded-lg bg-blue-500/10 border border-blue-500/20">
                                                <p className="font-medium text-blue-600 dark:text-blue-400 mb-1">Identity Verification</p>
                                                <p className="text-sm text-foreground/70">{account.playbook.identity_verification_notes}</p>
                                            </div>
                                        )}

                                        {account.playbook && (
                                            <ReportPlaybookDialog
                                                accountId={account.id}
                                                serviceName={account.name || account.domain}
                                                reported={account.playbook.reported_by_me}
                                            />
                                        )}

                                        {/* "I've deleted this" step */}
                                        <div className="flex items-start gap-4 p-4 rounded-lg bg-card border border-foreground/10">
                                            <div className="flex items-center justify-center h-8 w-8 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0">
                                                ✓
                                            </div>
                                            <div>
                                                <p className="font-medium text-foreground">I&apos;ve deleted this</p>
                                                <p className="text-sm text-foreground/60 mt-1">
                                                    Once you&apos;ve deleted your account, mark it as deleted here to track your progress.
                                                </p>
                                                <AlertDialog>
                                                    <AlertDialogTrigger asChild>
                                                        <Button className="mt-3 gap-2 bg-primary hover:bg-primary/90">
                                                            <CheckCircle2 className="h-4 w-4" />
                                                            I&apos;ve Deleted This Account
                                                        </Button>
                                                    </AlertDialogTrigger>
                                                    <AlertDialogContent className="bg-card border-foreground/10">
                                                        <AlertDialogHeader>
                                                            <AlertDialogTitle>Confirm Deletion</AlertDialogTitle>
                                                            <AlertDialogDescription>
                                                                Are you sure you&apos;ve successfully deleted your account on {account.name}? This will mark it as deleted in GhostSweep.
                                                            </AlertDialogDescription>
                                                        </AlertDialogHeader>
                                                        <AlertDialogFooter>
                                                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                            <AlertDialogAction
                                                                onClick={() => markAsDeleted.mutate([accountId])}
                                                                className="bg-primary hover:bg-primary/90"
                                                            >
                                                                {markAsDeleted.isPending ? <Spinner className="h-4 w-4" /> : "Confirm"}
                                                            </AlertDialogAction>
                                                        </AlertDialogFooter>
                                                    </AlertDialogContent>
                                                </AlertDialog>
                                            </div>
                                        </div>
                                    </div>
                                </>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Breaches Tab */}
                {account.is_breached && (
                    <TabsContent value="breaches" className="space-y-6 mt-6">
                        <Card className="border-foreground/10 bg-card">
                            <CardHeader>
                                <CardTitle className="text-lg flex items-center gap-2">
                                    <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400" />
                                    Data Breaches
                                </CardTitle>
                                <CardDescription>
                                    Your data was exposed in the following breaches
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                {account.breaches && account.breaches.length > 0 ? (
                                    <div className="space-y-4">
                                        {account.breaches.map((breach) => (
                                            <div
                                                key={breach.id}
                                                className="p-4 rounded-lg bg-red-500/5 border border-red-500/20"
                                            >
                                                <div className="flex items-center justify-between">
                                                    <h4 className="font-medium text-foreground">{breach.breach_name}</h4>
                                                    <Badge variant="destructive">
                                                        {formatDate(breach.breach_date)}
                                                    </Badge>
                                                </div>
                                                {breach.email && (
                                                    <p className="text-xs text-foreground/55 mt-1">Your account: {breach.email}</p>
                                                )}
                                                {breach.data_classes && breach.data_classes.length > 0 && (
                                                    <p className="text-sm text-foreground/80 mt-2">
                                                        <span className="font-medium">Data exposed:</span> {breach.data_classes.join(", ")}
                                                    </p>
                                                )}
                                                {breach.description && (
                                                    <p className="text-sm text-foreground/60 mt-2">{breach.description}</p>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="text-center py-8">
                                        <ShieldAlert className="h-12 w-12 text-red-600/50 dark:text-red-400/50 mx-auto mb-3" />
                                        <p className="text-foreground/60">
                                            This account was found in a breach, but details are not available.
                                        </p>
                                        <p className="text-sm text-foreground/55 mt-1">
                                            We recommend changing your password for this service.
                                        </p>
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        {/* Recommendations */}
                        <Card className="border-amber-500/20 bg-amber-500/5">
                            <CardHeader>
                                <CardTitle className="text-lg flex items-center gap-2 text-amber-700 dark:text-amber-400">
                                    <AlertTriangle className="h-5 w-5" />
                                    Recommended Actions
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                <div className="flex items-center gap-3">
                                    <div className="h-2 w-2 rounded-full bg-amber-400" />
                                    <p className="text-foreground/80">Change your password on {account.name}</p>
                                </div>
                                <div className="flex items-center gap-3">
                                    <div className="h-2 w-2 rounded-full bg-amber-400" />
                                    <p className="text-foreground/80">Enable two-factor authentication if available</p>
                                </div>
                                <div className="flex items-center gap-3">
                                    <div className="h-2 w-2 rounded-full bg-amber-400" />
                                    <p className="text-foreground/80">Check if you used the same password elsewhere</p>
                                </div>
                                <div className="flex items-center gap-3">
                                    <div className="h-2 w-2 rounded-full bg-amber-400" />
                                    <p className="text-foreground/80">Consider deleting the account if no longer needed</p>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>
                )}
            </Tabs>

            {/* v2: safety check, preview and consent before GhostSweep sends */}
            {account && sendDialogOpen && (
                <SendRequestsDialog open={sendDialogOpen} onOpenChange={setSendDialogOpen} userServiceIds={[account.id]} />
            )}

            {/* Deletion Email Modal */}
            {account && (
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
            )}
        </div>
    );
}

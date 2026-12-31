import Input from "@/components/ui/input";
import type { ScoreFactor } from "@/lib/risk-score";
import type { BreachCheckStatus } from "@/lib/breaches";
import { Search, Trash2, AlertTriangle, ChevronLeft, ChevronRight, ChevronRight as Chevron, ExternalLink, Bookmark, BookmarkCheck, X, Inbox } from "lucide-react";
import ServiceLogo from "@/components/service-logo";
import { useRouter } from "next/navigation";
import { Dispatch, SetStateAction, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Category } from "@/types";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { loadAccountEarly } from "../dashboard_queries";
import { useEarlyLoad } from "../use_early_load";
import { toast } from "sonner";
import LockedAccountsTeaser, { type LockedSummary } from "./locked_accounts_teaser";
import { UpgradeTrigger, usePaywall, UpgradeRequiredError, throwIfUpgradeRequired } from "../upgrade_paywall";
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
import { useMarkDeleted } from "./use_mark_deleted";
import DeletionRouteChip from "./deletion_route_chip";
import type { DeletionRoute } from "@/lib/deletion-route";
import { statusMeta } from "@/lib/deletion-status";
import SendRequestsDialog from "../deletion_requests/send_requests_dialog";

type StatusFilter = "all" | "breached" | "unused" | "deleted";
type SortOption = "risk" | "alphabetical" | "oldest";

type DeletionRequestInfo = {
    status: string;
    created_at: string;
    completed_at: string | null;
    flow_version?: number | null;
};

type AccountRow = {
    id: string;
    service_id: string;
    name: string;
    domain: string;
    category: Category;
    logo_url: string | null;
    is_breached: boolean;
    email_count: number;
    first_seen_at: string | null;
    last_seen_at: string | null;
    status: string | null;
    email: string | null;
    is_whitelisted: boolean;
    days_since_last_seen: number | null;
    risk_level: "high" | "medium" | "low";
    /** 0-100, from lib/risk-score */
    risk_score?: number;
    /** Why it's risky, most important first */
    risk_reasons?: string[];
    deletion_request: DeletionRequestInfo | null;
    deletion_route?: DeletionRoute;
    /** Added from a password manager export rather than found in a mailbox */
    from_password_manager?: boolean;
};

export interface AccountsResult {
    accounts: AccountRow[];
    totalCount: number;
    breachedCount: number | null;
    breachCheck?: BreachCheckStatus | null;
    unusedCount: number;
    deletedCount: number;
    privacyScore: number | null;
    privacyScoreFactors?: ScoreFactor[] | null;
    plan: string;
    blurred: boolean;
    previewOnly: boolean;
    previewCount: number | null;
    locked?: LockedSummary | null;
    availableEmails: string[];
    /** Feature flag: bulk "Send deletion requests" */
    deletionRequestsV2?: boolean;
    /** Paging over the filtered list (lib/account-paging) */
    filteredCount?: number;
    page?: number;
    pageSize?: number;
    pageCount?: number;
}

interface AccountsTableProps {
    accountsResult: AccountsResult | undefined;
    accountsStatus: "pending" | "error" | "success";
    /** True while a new page or filter loads over the old rows */
    isFetching?: boolean;
    status: StatusFilter;
    setStatus: Dispatch<SetStateAction<StatusFilter>>;
    sort: SortOption;
    setSort: Dispatch<SetStateAction<SortOption>>;
    search: string;
    setSearch: Dispatch<SetStateAction<string>>;
    emailFilter: string;
    setEmailFilter: Dispatch<SetStateAction<string>>;
    whitelistedFilter: string; // "true" or ""
    setWhitelistedFilter: Dispatch<SetStateAction<string>>;
    page: number;
    setPage: (page: number) => void;
}

const STATUS_TITLES: Record<StatusFilter, string> = {
    all: "All accounts",
    breached: "Breached accounts",
    unused: "Unused accounts",
    deleted: "Deletions",
};

const SORT_LABELS: Record<SortOption, string> = {
    risk: "Highest risk first",
    alphabetical: "A to Z",
    oldest: "Oldest first",
};

function lastSeenLabel(row: AccountRow): string {
    if (!row.last_seen_at) return row.from_password_manager ? "From password manager" : "Last email unknown";
    const d = row.days_since_last_seen;
    if (d === null) return "";
    if (d === 0) return "Emailed today";
    if (d < 30) return `Last email ${d}d ago`;
    if (d < 365) return `Last email ${Math.floor(d / 30)}mo ago`;
    const y = Math.floor(d / 365);
    return `Last email ${y} ${y === 1 ? "year" : "years"} ago`;
}

const RISK_STYLE: Record<AccountRow["risk_level"], string> = {
    high: "bg-red-500/10 text-red-700 dark:text-red-400 ring-red-500/20",
    medium: "bg-amber-500/10 text-amber-800 dark:text-amber-400 ring-amber-500/25",
    low: "bg-foreground/[0.04] text-foreground/60 ring-foreground/10",
};

function emptyCopy(status: StatusFilter, searching: boolean, kept: boolean): { title: string; body: string } {
    if (searching) return { title: "No matches", body: "Try a different name or website." };
    if (kept) return { title: "Nothing kept yet", body: "Accounts you keep stay off your deletion suggestions." };
    if (status === "breached") return { title: "No breached accounts", body: "None of your accounts showed up in a known data breach." };
    if (status === "unused") return { title: "Nothing unused", body: "Every account has emailed you in the last year." };
    if (status === "deleted") return { title: "No deletions yet", body: "Accounts you delete or request deletion for show up here." };
    return { title: "No accounts yet", body: "Run a scan to find the accounts tied to your email." };
}

export default function AccountsTable({
    accountsResult,
    accountsStatus,
    isFetching,
    status,
    setStatus,
    sort,
    setSort,
    search,
    setSearch,
    emailFilter,
    setEmailFilter,
    whitelistedFilter,
    setWhitelistedFilter,
    page,
    setPage,
}: AccountsTableProps) {
    const { openPaywall } = usePaywall();
    const router = useRouter();
    const queryClient = useQueryClient();
    const earlyLoad = useEarlyLoad();
    // Selection survives paging: kept by id with the row, so bulk actions see rows on other pages
    const [selected, setSelected] = useState<Map<string, AccountRow>>(new Map());
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
    // A selection belongs to one view: Restore under Deletions must not act on rows picked under All
    const viewKey = `${status}|${whitelistedFilter}|${emailFilter}`;
    const [selectionView, setSelectionView] = useState(viewKey);
    if (viewKey !== selectionView) {
        setSelectionView(viewKey);
        setSelected(new Map());
    }

    const isLoading = accountsStatus === "pending" && !accountsResult;
    const accounts = accountsResult?.accounts || [];
    const availableEmails = accountsResult?.availableEmails || [];
    const filteredCount = accountsResult?.filteredCount ?? accounts.length;
    const pageSize = accountsResult?.pageSize || accounts.length || 1;
    const pageCount = accountsResult?.pageCount ?? 1;
    const currentPage = accountsResult?.page ?? page;
    const firstShown = filteredCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
    const lastShown = Math.min(filteredCount, (currentPage - 1) * pageSize + accounts.length);

    const clearSelection = () => setSelected(new Map());

    // Bulk "I've deleted these": the user closes the accounts themselves, GhostSweep only records it
    const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
    const [sendIds, setSendIds] = useState<string[] | null>(null);
    const { markDeleted: markAsDeleted, restore: restoreAccounts } = useMarkDeleted({
        onMarked: () => {
            clearSelection();
            setConfirmBulkOpen(false);
        },
        onRestored: clearSelection,
    });

    const toggleWhitelist = useMutation({
        mutationFn: async ({ id, currentStatus }: { id: string; currentStatus: boolean }) => {
            const res = await fetch("/api/dashboard/accounts", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ids: [id], is_whitelisted: !currentStatus }),
            });
            if (!res.ok) throw new Error("Couldn't update Keep");
            return res.json();
        },
        onSuccess: (_d, v) => {
            queryClient.invalidateQueries({ queryKey: ["accounts"] });
            toast.success(v.currentStatus ? "No longer kept" : "Kept. We won't suggest deleting it.");
        },
        onError: () => toast.error("Couldn't update Keep"),
    });

    const hardDeleteMutation = useMutation({
        mutationFn: async (id: string) => {
            const res = await fetch(`/api/dashboard/accounts?id=${id}`, { method: "DELETE" });
            throwIfUpgradeRequired(res);
            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || "Failed to delete account");
            }
            return res.json();
        },
        onSuccess: () => {
            toast.success("Removed from your list");
            setConfirmDeleteId(null);
            queryClient.invalidateQueries({ queryKey: ["accounts"] });
        },
        onError: (error: Error) => {
            setConfirmDeleteId(null);
            if (error instanceof UpgradeRequiredError) return openPaywall("accounts");
            toast.error(error.message);
        },
    });

    const toggleRow = (row: AccountRow, on: boolean) =>
        setSelected((prev) => {
            const next = new Map(prev);
            if (on) next.set(row.id, row);
            else next.delete(row.id);
            return next;
        });
    const pageSelectedCount = accounts.filter((a) => selected.has(a.id)).length;
    const allOnPage = accounts.length > 0 && pageSelectedCount === accounts.length;
    const toggleAllOnPage = (on: boolean) =>
        setSelected((prev) => {
            const next = new Map(prev);
            for (const a of accounts) {
                if (on) next.set(a.id, a);
                else next.delete(a.id);
            }
            return next;
        });

    const selectedRows = [...selected.values()];
    const selectedIds = selectedRows.map((r) => r.id);
    // Only accounts GhostSweep can email a request for (a confirmed deletion address, nothing under way)
    const sendableIds = accountsResult?.deletionRequestsV2
        ? selectedRows.filter((r) => r.deletion_route === "send" && !r.deletion_request).map((r) => r.id)
        : [];

    const searching = search.trim().length > 0;
    const kept = whitelistedFilter === "true";
    const empty = emptyCopy(status, searching, kept);

    return (
        <div className="space-y-5">
            {/* Toolbar */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative w-full lg:max-w-sm">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40" />
                    <Input
                        id="search"
                        placeholder="Search by name or website"
                        className="h-10 bg-card pl-9"
                        value={search}
                        onChange={setSearch}
                    />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {availableEmails.length > 1 && (
                        <Select value={emailFilter} onValueChange={setEmailFilter}>
                            <SelectTrigger className="h-10 w-auto min-w-[180px] max-w-[260px] bg-card text-sm">
                                <Inbox className="h-4 w-4 text-foreground/45" />
                                <SelectValue placeholder="All inboxes" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All inboxes</SelectItem>
                                {availableEmails.map((email) => (
                                    <SelectItem key={email} value={email}>
                                        {email}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    )}

                    <Select value={sort} onValueChange={(v) => setSort(v as SortOption)}>
                        <SelectTrigger className="h-10 w-auto min-w-[170px] bg-card text-sm" aria-label="Sort">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {(Object.keys(SORT_LABELS) as SortOption[]).map((k) => (
                                <SelectItem key={k} value={k}>
                                    {SORT_LABELS[k]}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    <button
                        type="button"
                        onClick={() => setWhitelistedFilter(kept ? "" : "true")}
                        aria-pressed={kept}
                        className={`inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm transition-colors ${
                            kept ? "border-primary/40 bg-primary/[0.06] text-primary" : "border-border bg-card text-foreground/70 hover:text-foreground"
                        }`}
                    >
                        {kept ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                        Kept
                    </button>
                </div>
            </div>

            {/* List */}
            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                <header className="flex items-center gap-4 border-b border-border px-4 py-3 sm:px-5">
                    <Checkbox
                        checked={allOnPage ? true : pageSelectedCount > 0 ? "indeterminate" : false}
                        onCheckedChange={(v) => toggleAllOnPage(!!v)}
                        aria-label="Select all on this page"
                        disabled={accounts.length === 0}
                    />
                    <div className="flex min-w-0 flex-1 items-baseline gap-2">
                        <h2 className="truncate text-sm font-semibold text-foreground">
                            {kept ? "Kept accounts" : STATUS_TITLES[status]}
                        </h2>
                        {!isLoading && <span className="text-sm tabular-nums text-foreground/45">{filteredCount}</span>}
                        {(status !== "all" || kept || searching || emailFilter !== "all") && (
                            <button
                                type="button"
                                className="ml-1 inline-flex items-center gap-1 text-xs text-foreground/50 hover:text-foreground"
                                onClick={() => {
                                    setStatus("all");
                                    setWhitelistedFilter("");
                                    setSearch("");
                                    setEmailFilter("all");
                                }}
                            >
                                <X className="h-3 w-3" />
                                Clear filters
                            </button>
                        )}
                    </div>
                    {isFetching && !isLoading && <Spinner className="h-4 w-4 text-foreground/40" />}
                </header>

                {isLoading ? (
                    <ul className="divide-y divide-border" aria-label="Loading accounts">
                        {Array.from({ length: 8 }).map((_, i) => (
                            <li key={i} className="flex items-center gap-4 px-4 py-4 sm:px-5">
                                <Skeleton className="h-4 w-4" />
                                <Skeleton className="h-10 w-10 rounded-lg" />
                                <div className="flex-1 space-y-2">
                                    <Skeleton className="h-4 w-40" />
                                    <Skeleton className="h-3 w-64 max-w-full" />
                                </div>
                                <Skeleton className="hidden h-6 w-16 sm:block" />
                            </li>
                        ))}
                    </ul>
                ) : accounts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
                        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-foreground/[0.04]">
                            <Search className="h-5 w-5 text-foreground/40" />
                        </div>
                        <p className="text-base font-medium text-foreground">{empty.title}</p>
                        <p className="mt-1 max-w-sm text-sm text-foreground/55">{empty.body}</p>
                    </div>
                ) : (
                    <ul className={`divide-y divide-border transition-opacity ${isFetching ? "opacity-60" : ""}`}>
                        {accounts.map((row) => {
                            const name = row.name || row.domain;
                            const isSelected = selected.has(row.id);
                            const unused = (row.days_since_last_seen ?? 0) > 365 && !row.is_whitelisted;
                            const reasons = row.risk_reasons ?? [];
                            const request = row.deletion_request;
                            return (
                                <li
                                    key={row.id}
                                    className={`group relative flex cursor-pointer items-center gap-4 px-4 py-4 transition-colors sm:px-5 ${
                                        isSelected ? "bg-primary/[0.04]" : "hover:bg-foreground/[0.02]"
                                    }`}
                                    {...earlyLoad(() => loadAccountEarly(queryClient, row.id))}
                                    onClick={(e) => {
                                        const target = e.target as HTMLElement;
                                        if (target.closest("button, a, input, [role='checkbox']")) return;
                                        router.push(`/dashboard/accounts/${row.id}`);
                                    }}
                                >
                                    <Checkbox
                                        checked={isSelected}
                                        onCheckedChange={(v) => toggleRow(row, !!v)}
                                        aria-label={`Select ${name}`}
                                    />

                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-background">
                                        <ServiceLogo
                                            src={row.logo_url}
                                            domain={row.domain}
                                            name={name}
                                            fallbackClassName="text-foreground/55 text-sm font-semibold"
                                        />
                                    </div>

                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                            <span className="truncate text-[15px] font-medium text-foreground">{name}</span>
                                            {row.is_breached && !request && (
                                                <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-medium text-red-700 ring-1 ring-inset ring-red-500/20 dark:text-red-400">
                                                    <AlertTriangle className="h-3 w-3" />
                                                    Breached
                                                </span>
                                            )}
                                            {unused && !request && (
                                                <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-500/25 dark:text-amber-400">
                                                    Unused
                                                </span>
                                            )}
                                            {row.is_whitelisted && (
                                                <span className="rounded-full bg-primary/[0.08] px-2 py-0.5 text-[11px] font-medium text-primary ring-1 ring-inset ring-primary/20">
                                                    Kept
                                                </span>
                                            )}
                                        </div>
                                        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] text-foreground/50">
                                            <span className="truncate">{row.domain}</span>
                                            {row.email && (
                                                <>
                                                    <span aria-hidden>·</span>
                                                    <span className="truncate">{row.email}</span>
                                                </>
                                            )}
                                            <span aria-hidden className="hidden sm:inline">·</span>
                                            <span className="hidden sm:inline">{lastSeenLabel(row)}</span>
                                        </div>
                                        {reasons.length > 0 && !request && (
                                            <p className="mt-1 hidden truncate text-[13px] text-foreground/60 md:block" title={reasons.join(" · ")}>
                                                {reasons[0]}
                                            </p>
                                        )}
                                        {row.deletion_route && !request && (
                                            <div className="mt-2 md:hidden">
                                                <DeletionRouteChip route={row.deletion_route} />
                                            </div>
                                        )}
                                    </div>

                                    {/* Right side: status, then quick actions on hover */}
                                    <div className="flex shrink-0 items-center gap-3">
                                        {request ? (
                                            <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${statusMeta(request).className}`}>
                                                {statusMeta(request).label}
                                            </span>
                                        ) : (
                                            <>
                                                {row.deletion_route && (
                                                    <span className="hidden md:inline-flex">
                                                        <DeletionRouteChip route={row.deletion_route} />
                                                    </span>
                                                )}
                                                <span
                                                    className={`hidden rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset sm:inline-block ${RISK_STYLE[row.risk_level]}`}
                                                    title={reasons.join(" · ") || undefined}
                                                >
                                                    {row.risk_level} risk
                                                </span>
                                            </>
                                        )}

                                        {row.status !== "deleted" && (
                                            <div className="hidden items-center gap-0.5 lg:flex lg:opacity-0 lg:transition-opacity lg:group-hover:opacity-100 lg:focus-within:opacity-100">
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-8 w-8 text-foreground/50 hover:text-foreground"
                                                    onClick={() => window.open(`https://${row.domain}`, "_blank", "noopener,noreferrer")}
                                                    title={`Open ${row.domain}`}
                                                    aria-label={`Open ${row.domain}`}
                                                >
                                                    <ExternalLink className="h-4 w-4" />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className={`h-8 w-8 ${row.is_whitelisted ? "text-primary" : "text-foreground/50 hover:text-foreground"}`}
                                                    onClick={() => toggleWhitelist.mutate({ id: row.id, currentStatus: row.is_whitelisted })}
                                                    title={row.is_whitelisted ? "Kept: we won't suggest deleting it. Click to undo." : "Keep: we won't suggest deleting it"}
                                                    aria-label={row.is_whitelisted ? "Stop keeping" : "Keep"}
                                                >
                                                    {row.is_whitelisted ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                                                </Button>
                                                {confirmDeleteId === row.id ? (
                                                    <Button
                                                        size="sm"
                                                        className="h-8 gap-1 border border-red-500/40 bg-red-500/10 px-2 text-xs text-red-700 hover:bg-red-500/20 dark:text-red-400"
                                                        onClick={() => hardDeleteMutation.mutate(row.id)}
                                                        disabled={hardDeleteMutation.isPending}
                                                    >
                                                        Remove?
                                                    </Button>
                                                ) : (
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 text-foreground/35 hover:bg-red-500/5 hover:text-red-600 dark:hover:text-red-400"
                                                        onClick={() => setConfirmDeleteId(row.id)}
                                                        title="Remove from your list"
                                                        aria-label="Remove from your list"
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                )}
                                            </div>
                                        )}
                                        <Chevron className="h-4 w-4 text-foreground/25 transition-transform group-hover:translate-x-0.5" aria-hidden />
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}

                {/* Pagination */}
                {!isLoading && filteredCount > 0 && (
                    <footer className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-5">
                        <p className="text-sm tabular-nums text-foreground/55">
                            {firstShown}–{lastShown} <span className="text-foreground/40">of</span> {filteredCount}
                        </p>
                        {pageCount > 1 && (
                            <nav className="flex items-center gap-1" aria-label="Pages">
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 gap-1 px-2"
                                    onClick={() => setPage(currentPage - 1)}
                                    disabled={currentPage <= 1 || isFetching}
                                >
                                    <ChevronLeft className="h-4 w-4" />
                                    <span className="hidden sm:inline">Previous</span>
                                </Button>
                                <span className="px-2 text-sm tabular-nums text-foreground/60">
                                    {currentPage} / {pageCount}
                                </span>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 gap-1 px-2"
                                    onClick={() => setPage(currentPage + 1)}
                                    disabled={currentPage >= pageCount || isFetching}
                                >
                                    <span className="hidden sm:inline">Next</span>
                                    <ChevronRight className="h-4 w-4" />
                                </Button>
                            </nav>
                        )}
                    </footer>
                )}
            </section>

            {/* Bulk actions: floats at the bottom while anything is selected */}
            {selectedIds.length > 0 && (
                <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4 xl:left-60">
                    <div
                        role="toolbar"
                        aria-label="Selected accounts"
                        className="pointer-events-auto flex max-w-full items-center gap-2 overflow-x-auto rounded-xl border border-border bg-popover/95 p-2 pl-4 shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop-blur supports-[backdrop-filter]:bg-popover/80"
                    >
                        <span className="whitespace-nowrap text-sm font-medium tabular-nums text-foreground">
                            {selectedIds.length} selected
                        </span>
                        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
                        {status === "deleted" ? (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="whitespace-nowrap"
                                onClick={() => restoreAccounts.mutate(selectedIds)}
                                disabled={restoreAccounts.isPending}
                            >
                                {restoreAccounts.isPending ? <Spinner className="h-4 w-4" /> : "Restore"}
                            </Button>
                        ) : (
                            <>
                                {sendableIds.length > 0 && (
                                    <Button
                                        size="sm"
                                        className="whitespace-nowrap"
                                        onClick={() => setSendIds(sendableIds)}
                                        title="GhostSweep emails the request from the inbox the account was found in. The company does the deletion."
                                    >
                                        Send {sendableIds.length === 1 ? "deletion request" : `${sendableIds.length} deletion requests`}
                                    </Button>
                                )}
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="whitespace-nowrap"
                                    onClick={() => setConfirmBulkOpen(true)}
                                    disabled={markAsDeleted.isPending}
                                >
                                    {markAsDeleted.isPending ? <Spinner className="h-4 w-4" /> : "I've deleted these"}
                                </Button>
                            </>
                        )}
                        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-foreground/50" onClick={clearSelection} aria-label="Clear selection">
                            <X className="h-4 w-4" />
                        </Button>
                    </div>
                </div>
            )}

            {sendIds && (
                <SendRequestsDialog
                    open={!!sendIds}
                    onOpenChange={(open) => !open && setSendIds(null)}
                    userServiceIds={sendIds}
                    onQueued={clearSelection}
                />
            )}

            <AlertDialog open={confirmBulkOpen} onOpenChange={(open) => !markAsDeleted.isPending && setConfirmBulkOpen(open)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Have you closed {selectedIds.length === 1 ? "this account" : "these accounts"}?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {selectedIds.length === 1
                                ? "You're marking 1 account as deleted. GhostSweep doesn't delete it for you. Have you closed it on the site?"
                                : `You're marking ${selectedIds.length} accounts as deleted. GhostSweep doesn't delete them for you. Have you closed them on each site?`}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={markAsDeleted.isPending}>Not yet</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                // Keep the dialog open until the request finishes
                                e.preventDefault();
                                markAsDeleted.mutate(selectedIds);
                            }}
                            disabled={markAsDeleted.isPending}
                        >
                            {markAsDeleted.isPending ? <Spinner className="h-4 w-4" /> : `Yes, I've closed ${selectedIds.length === 1 ? "it" : "them"}`}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Free tier teaser */}
            {accountsResult?.previewOnly && accountsResult.locked && (
                <LockedAccountsTeaser
                    locked={accountsResult.locked}
                    previewCount={accountsResult.previewCount}
                    totalCount={accountsResult.totalCount}
                />
            )}
            {accountsResult?.previewOnly && !accountsResult.locked && (
                <div className="rounded-xl border border-border bg-card p-10 text-center">
                    <h3 className="text-xl font-semibold tracking-tight text-foreground">There&apos;s more to your digital footprint</h3>
                    <p className="mx-auto mt-2 max-w-md text-foreground/60">
                        You have <span className="font-semibold text-foreground">{accountsResult.totalCount} accounts</span> across the internet.
                        We&apos;re showing {accountsResult.previewCount} of them.
                    </p>
                    {(accountsResult.breachedCount ?? 0) > 0 && (
                        <p className="mt-2 text-sm text-red-700 dark:text-red-400">
                            {accountsResult.breachedCount} {accountsResult.breachedCount === 1 ? "account was" : "accounts were"} found in data breaches.
                        </p>
                    )}
                    <UpgradeTrigger
                        reason="accounts"
                        className="mt-6 inline-flex items-center justify-center rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
                    >
                        See all your accounts
                    </UpgradeTrigger>
                </div>
            )}
        </div>
    );
}

import Input from "@/components/ui/input";
import type { ScoreFactor } from "@/lib/risk-score";
import { Search, Trash2, AlertTriangle } from "lucide-react";
import ServiceLogo from "@/components/service-logo";
import { useRouter } from "next/navigation";
import { Dispatch, SetStateAction, useMemo, useState } from "react";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Category } from "@/types";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { TableRowsSkeleton } from "@/components/ui/table-skeleton";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { formatDate } from "@/utils/format_date";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useQueryClient, useMutation, useQuery } from "@tanstack/react-query";
import { RowSelectionState, VisibilityState, ColumnDef, useReactTable, getCoreRowModel, flexRender } from "@tanstack/react-table";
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
import { Badge } from "@/components/ui/badge";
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

interface AccountsTableProps {
    accountsResult: {
        accounts: AccountRow[];
        totalCount: number;
        breachedCount: number | null;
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
    };
    accountsStatus: "pending" | "error" | "success";
    status: StatusFilter;
    setStatus: Dispatch<SetStateAction<StatusFilter>>;
    sort: SortOption;
    setSort: Dispatch<SetStateAction<SortOption>>;
    search: string;
    setSearch: Dispatch<SetStateAction<string>>;
    emailFilter: string;
    setEmailFilter: Dispatch<SetStateAction<string>>;
    whitelistedFilter: string; // "true", "false", or ""
    setWhitelistedFilter: Dispatch<SetStateAction<string>>;
}

export default function AccountsTable({
    accountsResult,
    accountsStatus,
    status,
    setStatus,
    sort: _sort,
    setSort: _setSort,
    search,
    setSearch,
    emailFilter,
    setEmailFilter,
    whitelistedFilter,
    setWhitelistedFilter,
}: AccountsTableProps) {
    // Suppress unused var warnings (can be used for sorting UI later)
    void _sort;
    void _setSort;
    const { openPaywall } = usePaywall();
    const router = useRouter();
    const queryClient = useQueryClient();
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

    // const { } = useQuery<{ current_plan: "free" | "buster" | "pro"; scan_credits_remaining?: number }>({
    //     queryKey: ["plan"],
    //     queryFn: async () => {
    //         const res = await fetch("/api/plan");
    //         if (!res.ok) throw new Error("Failed to fetch plan");
    //         return res.json();
    //     },
    // });
    const upgradeLabel = "Upgrade to Pro →";

    const isLoading = accountsStatus === "pending";
    const accounts = accountsResult?.accounts || [];
    const availableEmails = accountsResult?.availableEmails || [];

    // Bulk "I've deleted these": the user closes the accounts themselves, GhostSweep only records it
    const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
    const [sendIds, setSendIds] = useState<string[] | null>(null);
    const { markDeleted: markAsDeleted, restore: restoreAccounts } = useMarkDeleted({
        onMarked: () => {
            setRowSelection({});
            setConfirmBulkOpen(false);
        },
        onRestored: () => setRowSelection({}),
    });

    const toggleWhitelist = useMutation({
        mutationFn: async ({ id, currentStatus }: { id: string, currentStatus: boolean }) => {
            const res = await fetch("/api/dashboard/accounts", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ids: [id], is_whitelisted: !currentStatus }),
            });

             if (!res.ok) {
                throw new Error("Couldn't update Keep");
            }
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["accounts"] });
            toast.success("Updated");
        },
        onError: () => toast.error("Couldn't update Keep")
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
            toast.success("Account permanently removed");
            setConfirmDeleteId(null);
            queryClient.invalidateQueries({ queryKey: ["accounts"] });
        },
        onError: (error: Error) => {
            setConfirmDeleteId(null);
            if (error instanceof UpgradeRequiredError) return openPaywall("accounts");
            toast.error(error.message);
        },
    });

    const columns = useMemo<ColumnDef<AccountRow>[]>(() => [
        {
            id: "select",
            header: ({ table }) => (
                <Checkbox
                    checked={table.getIsAllPageRowsSelected()}
                    onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
                    aria-label="Select all"
                />
            ),
            cell: ({ row }) => (
                <Checkbox
                    checked={row.getIsSelected()}
                    onCheckedChange={(value) => row.toggleSelected(!!value)}
                    aria-label="Select row"
                />
            ),
            enableSorting: false,
            enableHiding: false,
        },
        {
            accessorKey: "name",
            header: "Account",
            cell: ({ row }) => {
                const name = row.original.name || row.original.domain;
                const email = row.original.email;
                const isBreached = row.original.is_breached;
                const daysSinceLastSeen = row.original.days_since_last_seen;
                const logo = row.original.logo_url;
                const isWhitelisted = row.original.is_whitelisted;
                
                return (
                    <div className="flex items-start gap-3">
                        {/* Logo */}
                        <div className="h-8 w-8 rounded-full bg-foreground/10 overflow-hidden shrink-0 flex items-center justify-center">
                            <ServiceLogo
                                src={logo}
                                domain={row.original.domain}
                                name={name}
                                fallbackClassName="text-foreground/55 text-xs font-bold"
                            />
                        </div>

                        <div className="space-y-1">
                            <div className="flex items-center gap-2">
                                <span className="text-foreground font-medium">{name}</span>
                                {isBreached && <div className="h-1.5 w-1.5 rounded-full bg-red-400" title="Breached" />}
                                {daysSinceLastSeen && daysSinceLastSeen > 365 && !isWhitelisted && <div className="h-1.5 w-1.5 rounded-full bg-amber-400" title="Unused" />}
                                {isWhitelisted && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-medium border border-emerald-500/20">
                                        Kept
                                    </span>
                                )}
                            </div>
                            {email && (
                                <div className="text-xs text-foreground/50">{email}</div>
                            )}
                            {row.original.deletion_route && !row.original.deletion_request && (
                                <DeletionRouteChip route={row.original.deletion_route} />
                            )}
                        </div>
                    </div>
                );
            },
        },
        {
            accessorKey: "category",
            header: "Category",
            cell: ({ row }) => (
                <span className="text-sm text-foreground/80">{row.original.category}</span>
            ),
        },
        {
            accessorKey: "risk_info",
            header: "Status",
            cell: ({ row }) => {
                const isBreached = row.original.is_breached;
                const daysSinceLastSeen = row.original.days_since_last_seen;
                const isWhitelisted = row.original.is_whitelisted;
                const deletionRequest = row.original.deletion_request;

                // The deletion request's status, worded the same as the Deletions tab
                if (deletionRequest) {
                    const meta = statusMeta(deletionRequest);
                    return <Badge variant="outline" className={meta.className}>{meta.label}</Badge>;
                }

                if (isWhitelisted) return <span className="text-emerald-600 dark:text-emerald-400 text-sm">Kept</span>;
                if (isBreached) return <span className="text-red-600 dark:text-red-400 text-sm">Breached</span>;
                if (daysSinceLastSeen && daysSinceLastSeen > 365) return <span className="text-amber-700 dark:text-amber-400 text-sm">Unused</span>;

                return <span className="text-foreground/60 text-sm">Active</span>;
            },
        },
        {
            accessorKey: "risk_score",
            header: "Risk",
            cell: ({ row }) => {
                const level = row.original.risk_level;
                const reasons = row.original.risk_reasons ?? [];
                const className = level === "high" ? "text-red-600 dark:text-red-400" : level === "medium" ? "text-amber-700 dark:text-amber-400" : "text-foreground/60";
                return (
                    <div className="max-w-[260px] space-y-0.5">
                        <span className={`text-sm font-medium capitalize ${className}`}>{level}</span>
                        {reasons.slice(0, 2).map((r) => (
                            <div key={r} className="text-xs text-foreground/55 leading-snug">{r}</div>
                        ))}
                    </div>
                );
            },
        },
        {
            accessorKey: "last_activity",
            header: "Last Seen",
            cell: ({ row }) => {
                const lastSeen = row.original.last_seen_at;
                const daysSince = row.original.days_since_last_seen;

                if (!lastSeen) {
                    if (row.original.from_password_manager) {
                        return <span className="text-foreground/55 text-sm">Password manager</span>;
                    }
                    return <span className="text-foreground/55 text-sm">Unknown</span>;
                }

                if (daysSince !== null) {
                    if (daysSince === 0) return <span className="text-foreground/80 text-sm">Today</span>;
                    if (daysSince < 30) return <span className="text-foreground/80 text-sm">{daysSince}d ago</span>;
                    if (daysSince < 365) return <span className="text-foreground/80 text-sm">{Math.floor(daysSince / 30)}m ago</span>;
                    return <span className="text-foreground/80 text-sm">{Math.floor(daysSince / 365)}y ago</span>;
                }

                return <span className="text-foreground/80 text-sm">{formatDate(lastSeen)}</span>;
            },
        },
        {
            id: "actions",
            enableHiding: false,
            cell: ({ row }) => {
                const domain = row.original.domain;
                const isDeleted = row.original.status === "deleted";
                const isWhitelisted = row.original.is_whitelisted;
                const id = row.original.id;

                if (isDeleted) return null;

                return (
                    <div className="flex items-center gap-2">
                        <Button
                            variant="ghost"
                            size="sm"
                            className="text-xs text-foreground/60 hover:text-foreground"
                            onClick={() => window.open(`https://${domain}`, "_blank")}
                        >
                            Visit
                        </Button>
                        <Button
                            variant="ghost" 
                            size="sm"
                            className={`text-xs ${isWhitelisted ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground/55 hover:text-foreground'}`}
                            onClick={() => toggleWhitelist.mutate({ id, currentStatus: isWhitelisted })}
                            title={isWhitelisted ? "Kept: we won't suggest deleting it. Click to undo." : "Keep this account: we won't suggest deleting it"}
                        >
                            {isWhitelisted ? "Kept" : "Keep"}
                        </Button>
                        {confirmDeleteId === id ? (
                            <Button
                                size="sm"
                                className="h-7 border border-red-500/50 text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/20 text-[10px] gap-1 px-2"
                                onClick={() => hardDeleteMutation.mutate(id)}
                                disabled={hardDeleteMutation.isPending}
                            >
                                <AlertTriangle className="h-3 w-3" />
                                Confirm
                            </Button>
                        ) : (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-foreground/20 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/5 px-1.5"
                                onClick={() => setConfirmDeleteId(id)}
                                title="Permanently remove this account"
                            >
                                <Trash2 className="h-3 w-3" />
                            </Button>
                        )}
                    </div>
                );
            },
        },
    ], [toggleWhitelist, confirmDeleteId, setConfirmDeleteId, hardDeleteMutation]);

    // eslint-disable-next-line react-hooks/incompatible-library
    const table = useReactTable({
        data: accounts,
        columns,
        getCoreRowModel: getCoreRowModel(),
        state: {
            columnVisibility,
            rowSelection,
        },
        onColumnVisibilityChange: setColumnVisibility,
        onRowSelectionChange: setRowSelection,
    });

    const selectedRows = table.getFilteredSelectedRowModel().rows;
    const selectedIds = selectedRows.map(row => row.original.id);
    // Only accounts GhostSweep can email a request for (a confirmed deletion address, nothing under way)
    const sendableIds = accountsResult?.deletionRequestsV2
        ? selectedRows.filter(row => row.original.deletion_route === "send" && !row.original.deletion_request).map(row => row.original.id)
        : [];

    return (
        <div className="space-y-4">
            {/* Filters Toolbar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 py-4">
                <div className="flex flex-1 items-center gap-2">
                    {/* Search */}
                    <div className="relative max-w-sm w-full md:w-64">
                         <Search className="absolute left-2 top-2.5 h-4 w-4 text-foreground/55" />
                        <Input
                        id="search"
                            placeholder="Search accounts..."
                            className="pl-8 bg-background/20 border-foreground/10 h-9 text-sm"
                            value={search}
                            onChange={setSearch}
                        />
                    </div>
                    
                    {/* Email Filter */}
                    <Select value={emailFilter} onValueChange={setEmailFilter}>
                        <SelectTrigger className="w-[180px] h-9 bg-background/20 border-foreground/10 text-xs">
                          <SelectValue placeholder="Filter by Email" />
                        </SelectTrigger>
                        <SelectContent className="bg-card border-foreground/10">
                            <SelectItem value="all">All Emails</SelectItem>
                            {availableEmails.map((email) => (
                                <SelectItem key={email} value={email}>{email}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                <div className="flex items-center gap-3">
                    {/* Whitelist Toggle */}
                    <div className="flex items-center space-x-2 border-r border-foreground/10 pr-4 mr-2">
                        <Switch 
                            id="whitelist-mode" 
                            checked={whitelistedFilter === "true"}
                            onCheckedChange={(checked) => setWhitelistedFilter(checked ? "true" : "")}
                        />
                        <Label htmlFor="whitelist-mode" className="text-xs text-foreground/70">Show kept only</Label>
                    </div>

                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="outline" size="sm" className="bg-background/20 border-foreground/10 h-9">
                                {status === "all" ? "All Status" : 
                                 status === "breached" ? "Breached" :
                                 status === "unused" ? "Unused" : 
                                 status === "deleted" ? "Deletions" : status}
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="bg-card border-foreground/10">
                            <DropdownMenuItem onClick={() => setStatus("all")}>All Accounts</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setStatus("breached")}>Breached</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setStatus("unused")}>Unused</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setStatus("deleted")}>Deletions</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>

                    {selectedIds.length > 0 && status === "deleted" && (
                        <Button
                            variant="ghost"
                            size="sm"
                            className="h-9"
                            onClick={() => restoreAccounts.mutate(selectedIds)}
                            disabled={restoreAccounts.isPending}
                        >
                            {restoreAccounts.isPending ? <Spinner className="h-4 w-4" /> : `Restore (${selectedIds.length})`}
                        </Button>
                    )}
                    {sendableIds.length > 0 && status !== "deleted" && (
                        <Button
                            size="sm"
                            className="h-9"
                            onClick={() => setSendIds(sendableIds)}
                            title="GhostSweep emails the request from the inbox the account was found in. The company does the deletion."
                        >
                            Send deletion {sendableIds.length === 1 ? "request" : "requests"} ({sendableIds.length})
                        </Button>
                    )}
                    {selectedIds.length > 0 && status !== "deleted" && (
                        <Button
                            variant="ghost"
                            size="sm"
                            className="text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 h-9"
                            onClick={() => setConfirmBulkOpen(true)}
                            disabled={markAsDeleted.isPending}
                        >
                            {markAsDeleted.isPending ? (
                                <Spinner className="h-4 w-4" />
                            ) : (
                                `I've deleted ${selectedIds.length === 1 ? "this" : "these"} (${selectedIds.length})`
                            )}
                        </Button>
                    )}
                </div>
            </div>

            {sendIds && (
                <SendRequestsDialog
                    open={!!sendIds}
                    onOpenChange={(open) => !open && setSendIds(null)}
                    userServiceIds={sendIds}
                    onQueued={() => setRowSelection({})}
                />
            )}

            <AlertDialog open={confirmBulkOpen} onOpenChange={(open) => !markAsDeleted.isPending && setConfirmBulkOpen(open)}>
                <AlertDialogContent className="bg-card border-foreground/10">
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

            {/* Table */}
            <div className="rounded-lg border border-foreground/10 bg-card overflow-hidden">
                <Table>
                    <TableHeader>
                        {table.getHeaderGroups().map((headerGroup) => (
                            <TableRow key={headerGroup.id} className="border-foreground/10 hover:bg-foreground/2">
                                {headerGroup.headers.map((header) => (
                                    <TableHead key={header.id} className="text-foreground/55 font-medium">
                                        {header.isPlaceholder
                                            ? null
                                            : flexRender(
                                                  header.column.columnDef.header,
                                                  header.getContext()
                                              )}
                                    </TableHead>
                                ))}
                            </TableRow>
                        ))}
                    </TableHeader>
                    <TableBody>
                        {isLoading ? (
                            <TableRowsSkeleton rows={8} columns={columns.length} />
                        ) : table.getRowModel().rows?.length ? (
                            table.getRowModel().rows.map((row) => (
                                <TableRow
                                    key={row.id}
                                    data-state={row.getIsSelected() && "selected"}
                                    className="animate-content-in border-foreground/10 hover:bg-foreground/5 cursor-pointer transition-colors"
                                    onClick={(e) => {
                                        // Don't navigate if clicking on checkbox, buttons, or other interactive elements
                                        const target = e.target as HTMLElement;
                                        if (
                                            target.closest('button') || 
                                            target.closest('input[type="checkbox"]') ||
                                            target.closest('[role="checkbox"]')
                                        ) {
                                            return;
                                        }
                                        router.push(`/dashboard/accounts/${row.original.id}`);
                                    }}
                                >
                                    {row.getVisibleCells().map((cell) => (
                                        <TableCell key={cell.id} className="py-3">
                                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            ))
                        ) : (
                            <TableRow>
                                <TableCell colSpan={columns.length} className="h-24 text-center text-foreground/55">
                                    No accounts found.
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>

            {/* Free tier teaser */}
            {accountsResult?.previewOnly && accountsResult.locked && (
                <LockedAccountsTeaser
                    locked={accountsResult.locked}
                    previewCount={accountsResult.previewCount}
                    totalCount={accountsResult.totalCount}
                />
            )}
            {accountsResult?.previewOnly && !accountsResult.locked && (
                <div className="rounded-lg border border-purple-500/30 bg-purple-500/5 p-8 text-center">
                    <div className="text-5xl mb-4">👻</div>
                    <h3 className="text-xl text-foreground font-semibold mb-3">Your Digital Shadow Is Bigger</h3>
                    <p className="text-foreground/60 mb-2 max-w-md mx-auto">
                        You have <span className="text-purple-600 dark:text-purple-400 font-bold">{accountsResult.totalCount} accounts</span> scattered across the internet.
                        We&apos;re only showing {accountsResult.previewCount} of them.
                    </p>
                    {(accountsResult.breachedCount ?? 0) > 0 && (
                        <p className="text-red-600 dark:text-red-400 text-sm mb-4">
                            ⚠️ {accountsResult.breachedCount} account(s) found in data breaches
                        </p>
                    )}
                    <p className="text-foreground/55 text-sm mb-6">
                        Upgrade to see all accounts, delete them, and protect your privacy.
                    </p>
                    <UpgradeTrigger reason="accounts" className="inline-flex items-center justify-center rounded-lg bg-primary hover:bg-primary/90 px-6 py-3 text-sm font-medium text-primary-foreground transition">
                        {upgradeLabel}
                    </UpgradeTrigger>
                </div>
            )}
        </div>
    );
}
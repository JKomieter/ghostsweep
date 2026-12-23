"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState, Suspense, useEffect } from "react";
import Loading from "../loading";
import { useSearchParams, useRouter } from "next/navigation";
import AccountsTable, { type AccountsResult } from "../_components/accounts/accounts_table";
import AccountsOverview from "../_components/accounts/accounts_overview";
import { ACCOUNTS_PAGE_SIZE } from "@/lib/account-paging";
import AccountsOverviewSkeleton from "../_components/accounts/accounts_overview_skeleton";
import DeletionRequestsTable, {
    type DeletionFilter,
    type DeletionRequestsResult,
} from "../_components/user_services/service_tabs/deletion_requests_table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { KeyRound } from "lucide-react";
import DeletionReportButton from "../_components/deletion_requests/deletion_report_button";
import PasswordImportDialog from "../_components/accounts/password_import_dialog";

type StatusFilter = "all" | "breached" | "unused" | "deleted";
type SortOption = "risk" | "alphabetical" | "oldest";

const DELETIONS_PAGE_SIZE = 25;

/** "212 accounts signed up with your email. 9 breached, 40 unused for over a year." */
function summaryLine(r?: AccountsResult): string {
    if (!r) return "Every account tied to your email, in one place.";
    if (r.totalCount === 0) return "Run a scan to find every account tied to your email.";
    const parts: string[] = [];
    if (r.breachedCount) parts.push(`${r.breachedCount} breached`);
    if (r.unusedCount) parts.push(`${r.unusedCount} unused for over a year`);
    const lead = `${r.totalCount} ${r.totalCount === 1 ? "account" : "accounts"} signed up with your email.`;
    return parts.length ? `${lead} ${parts.join(", ")}.` : `${lead} Nothing urgent right now.`;
}

// Extract component that uses useSearchParams
function AccountsPageContent() {
    const searchParams = useSearchParams();
    const router = useRouter();

    // Initialize state from URL params
    const [activeTab, setActiveTab] = useState(searchParams.get("tab") || "accounts");
    const [status, setStatus] = useState<StatusFilter>(
        (searchParams.get("status") as StatusFilter) || "all"
    );
    const [sort, setSort] = useState<SortOption>(
        (searchParams.get("sort") as SortOption) || "risk"
    );
    const [search, setSearch] = useState(searchParams.get("search") || "");
    // Query after typing pauses, not on every keystroke
    const [debouncedSearch, setDebouncedSearch] = useState(search);
    useEffect(() => {
        const t = setTimeout(() => setDebouncedSearch(search.trim()), 250);
        return () => clearTimeout(t);
    }, [search]);
    const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get("page")) || 1));
    const [emailFilter, setEmailFilter] = useState(searchParams.get("email") || "all");
    const [whitelistedFilter, setWhitelistedFilter] = useState(searchParams.get("whitelisted") || "");
    const [deletionsPage, setDeletionsPage] = useState(1);
    const [importOpen, setImportOpen] = useState(false);
    const [deletionsFilter, setDeletionsFilter] = useState<DeletionFilter>(() => {
        const f = searchParams.get("deletions");
        return f === "attention" || f === "open" || f === "done" ? f : "all";
    });

    // A new filter starts from page 1
    const filterKey = `${status}|${sort}|${debouncedSearch}|${emailFilter}|${whitelistedFilter}`;
    const [lastFilterKey, setLastFilterKey] = useState(filterKey);
    if (filterKey !== lastFilterKey) {
        setLastFilterKey(filterKey);
        setPage(1);
    }

    // Sync filter changes to URL
    useEffect(() => {
        const params = new URLSearchParams();
        if (activeTab !== "accounts") params.set("tab", activeTab);
        if (status !== "all") params.set("status", status);
        if (sort !== "risk") params.set("sort", sort);
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (emailFilter !== "all") params.set("email", emailFilter);
        if (whitelistedFilter) params.set("whitelisted", whitelistedFilter);
        if (page > 1) params.set("page", String(page));
        if (activeTab === "deletions" && deletionsFilter !== "all") params.set("deletions", deletionsFilter);
        
        const newUrl = params.toString() ? `?${params.toString()}` : "";
        router.replace(`/dashboard/accounts${newUrl}`, { scroll: false });
    }, [activeTab, status, sort, debouncedSearch, emailFilter, whitelistedFilter, page, deletionsFilter, router]);

    // Fetch accounts data: one page; counts and the score cover every account
    const { data: accountsResult, status: accountsStatus, isFetching: accountsFetching } = useQuery<AccountsResult>({
        queryKey: ["accounts", status, sort, debouncedSearch, emailFilter, whitelistedFilter, page],
        queryFn: async () => {
            const params = new URLSearchParams();
            if (status !== "all") params.set("status", status);
            if (sort !== "risk") params.set("sort", sort);
            if (debouncedSearch) params.set("search", debouncedSearch);
            if (emailFilter !== "all") params.set("email", emailFilter);
            if (whitelistedFilter) params.set("whitelisted", whitelistedFilter);
            params.set("page", String(page));
            params.set("pageSize", String(ACCOUNTS_PAGE_SIZE));

            const res = await fetch(`/api/dashboard/accounts?${params.toString()}`);
            if (!res.ok) throw new Error("Failed to fetch accounts");
            return res.json();
        },
        placeholderData: keepPreviousData,
        refetchOnWindowFocus: false,
    });

    // Fetch deletion requests data for second tab
    const { data: deletionRequestsResult, status: deletionRequestsStatus } = useQuery<DeletionRequestsResult>({
        queryKey: ["deletion_requests", deletionsFilter, deletionsPage],
        queryFn: async () => {
            const res = await fetch(
                `/api/deletion_requests?page=${deletionsPage}&pageSize=${DELETIONS_PAGE_SIZE}&filter=${deletionsFilter}`
            );
            if (!res.ok) throw new Error("Failed to fetch deletion requests");
            return res.json();
        },
        placeholderData: keepPreviousData,
        refetchOnWindowFocus: false,
        enabled: activeTab === "deletions",
    });
    
    return (
        <div className="p-4 md:p-8 min-h-[calc(100vh-3.5rem)]">
            <div className="max-w-6xl mx-auto space-y-8 pb-24">
                <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                    <div className="space-y-2">
                        <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Your accounts</h1>
                        <p className="max-w-xl text-base text-foreground/60">{summaryLine(accountsResult)}</p>
                    </div>
                    {/* Accounts a scan can't find: ones that never emailed the user */}
                    <Button variant="outline" className="gap-2 self-start bg-card sm:self-auto" onClick={() => setImportOpen(true)}>
                        <KeyRound className="h-4 w-4" />
                        Import from password manager
                    </Button>
                </header>
                <PasswordImportDialog open={importOpen} onOpenChange={setImportOpen} />

                {!accountsResult && accountsStatus === "pending" && <AccountsOverviewSkeleton />}
                {accountsResult && (
                    <AccountsOverview
                        privacyScore={accountsResult.privacyScore}
                        factors={accountsResult.privacyScoreFactors}
                        totalCount={accountsResult.totalCount}
                        breachedCount={accountsResult.breachedCount}
                        breachCheck={accountsResult.breachCheck}
                        unusedCount={accountsResult.unusedCount}
                        deletedCount={accountsResult.deletedCount}
                        active={status}
                        onSelect={(f) => {
                            setStatus(f);
                            setActiveTab("accounts");
                        }}
                    />
                )}

                {/* Tabs */}
                <Tabs value={activeTab} onValueChange={setActiveTab}>
                    <TabsList className="bg-transparent border-b border-foreground/10">
                        <TabsTrigger 
                            value="accounts" 
                            className="data-[state=active]:bg-transparent data-[state=active]:border-b-2 data-[state=active]:border-foreground data-[state=active]:text-foreground text-foreground/60 rounded-none"
                        >
                            Accounts
                        </TabsTrigger>
                        <TabsTrigger 
                            value="deletions" 
                            className="data-[state=active]:bg-transparent data-[state=active]:border-b-2 data-[state=active]:border-foreground data-[state=active]:text-foreground text-foreground/60 rounded-none"
                        >
                            Deletions
                        </TabsTrigger>
                    </TabsList>

                    <TabsContent value="accounts" className="space-y-6">
                        {/* Rendered while loading too: the table shows its own skeleton rows */}
                        {(accountsResult || accountsStatus === "pending") && (
                            <AccountsTable
                                accountsResult={accountsResult}
                                accountsStatus={accountsStatus}
                                isFetching={accountsFetching}
                                page={page}
                                setPage={(p) => {
                                    setPage(p);
                                    window.scrollTo({ top: 0, behavior: "smooth" });
                                }}
                                status={status}
                                setStatus={setStatus}
                                sort={sort}
                                setSort={setSort}
                                search={search}
                                setSearch={setSearch}
                                emailFilter={emailFilter}
                                setEmailFilter={setEmailFilter}
                                whitelistedFilter={whitelistedFilter}
                                setWhitelistedFilter={setWhitelistedFilter}
                            />
                        )}
                    </TabsContent>

                    <TabsContent value="deletions" className="space-y-6">
                        <div className="flex justify-end">
                            <DeletionReportButton />
                        </div>
                        {(deletionRequestsResult || deletionRequestsStatus === "pending") && (
                            <DeletionRequestsTable
                                deletionRequestsResult={deletionRequestsResult}
                                deletionRequestsStatus={deletionRequestsStatus}
                                page={deletionsPage}
                                pageSize={DELETIONS_PAGE_SIZE}
                                onPageChange={setDeletionsPage}
                                filter={deletionsFilter}
                                onFilterChange={(f) => {
                                    setDeletionsFilter(f);
                                    setDeletionsPage(1);
                                }}
                            />
                        )}
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    );
}

// Main component with Suspense wrapper
export default function AccountsPage() {
    return (
        <Suspense fallback={<Loading />}>
            <AccountsPageContent />
        </Suspense>
    );
}

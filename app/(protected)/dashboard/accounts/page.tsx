"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState, Suspense, useEffect } from "react";
import Loading from "../loading";
import { useSearchParams, useRouter } from "next/navigation";
import AccountsTable from "../_components/accounts/accounts_table";
import AccountsPageTitle from "../_components/accounts/accounts_page_title";
import AccountsMetrics from "../_components/accounts/accounts_metrics";
import PrivacyScoreCard from "../_components/accounts/privacy_score_card";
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
    const [emailFilter, setEmailFilter] = useState(searchParams.get("email") || "all");
    const [whitelistedFilter, setWhitelistedFilter] = useState(searchParams.get("whitelisted") || "");
    const [deletionsPage, setDeletionsPage] = useState(1);
    const [importOpen, setImportOpen] = useState(false);
    const [deletionsFilter, setDeletionsFilter] = useState<DeletionFilter>(() => {
        const f = searchParams.get("deletions");
        return f === "attention" || f === "open" || f === "done" ? f : "all";
    });

    // Sync filter changes to URL
    useEffect(() => {
        const params = new URLSearchParams();
        if (activeTab !== "accounts") params.set("tab", activeTab);
        if (status !== "all") params.set("status", status);
        if (sort !== "risk") params.set("sort", sort);
        if (search) params.set("search", search);
        if (emailFilter !== "all") params.set("email", emailFilter);
        if (whitelistedFilter) params.set("whitelisted", whitelistedFilter);
        if (activeTab === "deletions" && deletionsFilter !== "all") params.set("deletions", deletionsFilter);
        
        const newUrl = params.toString() ? `?${params.toString()}` : "";
        router.replace(`/dashboard/accounts${newUrl}`, { scroll: false });
    }, [activeTab, status, sort, search, emailFilter, whitelistedFilter, deletionsFilter, router]);

    // Fetch accounts data
    const { data: accountsResult, status: accountsStatus } = useQuery({
        queryKey: ["accounts", status, sort, search, emailFilter, whitelistedFilter],
        queryFn: async () => {
            const params = new URLSearchParams();
            if (status !== "all") params.set("status", status);
            if (sort !== "risk") params.set("sort", sort);
            if (search) params.set("search", search);
            if (emailFilter !== "all") params.set("email", emailFilter);
            if (whitelistedFilter) params.set("whitelisted", whitelistedFilter);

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
    
    const isLoading = accountsStatus === "pending" || deletionRequestsStatus === "pending";

    return (
        <div className="p-4 md:p-8 min-h-[calc(100vh-3.5rem)]">
            <div className="max-w-6xl mx-auto space-y-8">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <AccountsPageTitle />
                    {/* Accounts a scan can't find: ones that never emailed the user */}
                    <Button variant="outline" size="sm" className="gap-2 self-start sm:self-auto" onClick={() => setImportOpen(true)}>
                        <KeyRound className="h-4 w-4" />
                        Import from password manager
                    </Button>
                </div>
                <PasswordImportDialog open={importOpen} onOpenChange={setImportOpen} />
                
                {/* Privacy Score and Metrics */}
                {!accountsResult && accountsStatus === "pending" && <AccountsOverviewSkeleton />}
                {accountsResult && (
                    <>
                        <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
                            <PrivacyScoreCard
                                privacyScore={accountsResult.privacyScore}
                                factors={accountsResult.privacyScoreFactors}
                            />
                            <div className="lg:col-span-4">
                                <AccountsMetrics
                                    totalCount={accountsResult.totalCount}
                                    breachedCount={accountsResult.breachedCount}
                                    breachCheck={accountsResult.breachCheck}
                                    unusedCount={accountsResult.unusedCount}
                                    deletedCount={accountsResult.deletedCount}
                                    isLoading={isLoading}
                                />
                            </div>
                        </div>
                    </>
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

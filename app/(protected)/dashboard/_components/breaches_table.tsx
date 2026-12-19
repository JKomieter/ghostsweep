"use client";

import { Button } from "@/components/ui/button";
import { TableRowsSkeleton } from "@/components/ui/table-skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow, Table } from "@/components/ui/table";
import { formatDate } from "@/utils/format_date";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState } from "react";
import { BreachDetailsSheet } from "./breach_details";
import { UserBreachesQueryResult } from "@/queryTypes";
import { Breach } from "@/types";
import { UpgradeTrigger } from "./upgrade_paywall";

function severityLabel(breach: Breach) {
    const pwn = breach.pwn_count ?? 0;
    const sensitive = breach.is_sensitive === true;

    if (sensitive && pwn >= 10_000_000) {
        return { label: "Critical", className: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40" };
    }
    if (sensitive || pwn >= 1_000_000) {
        return { label: "High", className: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/40" };
    }
    if (pwn > 0) {
        return { label: "Medium", className: "bg-yellow-500/15 text-yellow-800 dark:text-yellow-200 border-yellow-500/40" };
    }
    return { label: "Low", className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40" };
}

export default function Breaches() {
    const [userBreachId, setUserBreachId] = useState<string | null>(null);
    const [open, setOpen] = useState(false);

    const { data: userBreachesQueryResult, status, refetch } = useQuery<UserBreachesQueryResult>({
        queryKey: ["user_breaches"],
        queryFn: async () => {
            const res = await fetch("/api/user_breaches");
            if (!res.ok) throw new Error("Network response was not ok");
            return res.json();
        },
        refetchOnWindowFocus: false,
    });

    const queryClient = useQueryClient();
    const inboxBreaches = userBreachesQueryResult?.inboxBreaches ?? [];
    const addAccount = useMutation({
        mutationFn: async (emailBreachId: string) => {
            const res = await fetch("/api/user_breaches/add_account", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email_breach_id: emailBreachId }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Couldn't add that account");
            return data as { domain: string };
        },
        onSuccess: (r) => {
            toast.success(`Added ${r.domain} to your accounts`, { description: "It's linked to the breach and has its deletion steps." });
            queryClient.invalidateQueries({ queryKey: ["user_breaches"] });
            queryClient.invalidateQueries({ queryKey: ["accounts"] });
        },
        onError: (e: Error) => toast.error(e.message),
    });

    const isLoading = status === "pending";
    const loadFailed = status === "error";
    const check = userBreachesQueryResult?.check;
    const totalCount = userBreachesQueryResult?.total ?? 0;
    const gated = userBreachesQueryResult?.gated ?? false;
    const currentPlan = userBreachesQueryResult?.currentPlan ?? "free";

    // Pro-only list data (API returns [] for free)
    const breaches = userBreachesQueryResult?.userBreaches ?? [];

    const isFree = currentPlan === "free";
    const showUpgradeBanner = isFree && totalCount > 0;

    const { data: planData } = useQuery<{ current_plan: "free" | "buster" | "pro"; scan_credits_remaining?: number }>({
        queryKey: ["plan"],
        queryFn: async () => {
            const res = await fetch("/api/plan");
            if (!res.ok) throw new Error("Failed to fetch plan");
            return res.json();
        },
    });

    return (
        <div className="rounded-lg border border-foreground/10 bg-card p-6 min-h-[300px] sm:col-span-2 col-span-1 overflow-y-auto overflow-x-auto flex flex-col">
            <div className="mb-4">
                <h2 className="text-sm font-medium tracking-wide text-foreground">Recent Breaches</h2>

                {check?.state === "failed" && (
                    <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                        Couldn&apos;t check breaches for {check.failedInboxes.filter(Boolean).join(", ") || "your inbox"}. We&apos;ll try again automatically; this isn&apos;t the same as &quot;no breaches&quot;.
                    </p>
                )}
                {check?.state === "not_checked" && (
                    <p className="mt-2 text-xs text-foreground/55">
                        Breaches haven&apos;t been checked yet for {check.uncheckedInboxes.filter(Boolean).join(", ") || "your inbox"}. Run a scan to check them.
                    </p>
                )}

                {showUpgradeBanner && (
                    <div className="mt-3 rounded-lg border border-foreground/10 bg-card p-3">
                        <p className="text-xs text-foreground/60">
                            We found <strong className="text-foreground">{totalCount}</strong> breaches linked to your data.
                            <UpgradeTrigger reason="generic">
                                <button className="text-foreground/90 underline underline-offset-2 ml-1 hover:text-foreground">
                                    Upgrade
                                </button>
                            </UpgradeTrigger>{" "}
                            to delete the breached accounts and get alerted when new breaches hit.
                        </p>
                    </div>
                )}
            </div>

            <div className="flex flex-col gap-4 flex-1">
                <Table className="h-full flex-1">
                    <TableHeader>
                        <TableRow>
                            <TableHead className="w-[25%] text-xs font-medium text-foreground/55">Breach</TableHead>
                            <TableHead className="w-[20%] text-xs font-medium text-foreground/55">Your account</TableHead>
                            <TableHead className="w-[12%] text-xs font-medium text-foreground/55">Breach Date</TableHead>
                            <TableHead className="w-[23%] text-xs font-medium text-foreground/55">Data Exposed</TableHead>
                            <TableHead className="w-[10%] text-xs font-medium text-foreground/55">Severity</TableHead>
                            <TableHead className="w-[10%] text-xs font-medium text-foreground/55 text-right">Actions</TableHead>
                        </TableRow>
                    </TableHeader>

                    <TableBody>
                        {isLoading ? (
                            <TableRowsSkeleton rows={4} columns={6} />
                        ) : loadFailed ? (
                            <TableRow>
                                <TableCell colSpan={6} className="h-24 text-center text-xs text-foreground/55">
                                    Couldn&apos;t load your breaches.{" "}
                                    <button className="underline underline-offset-2" onClick={() => refetch()}>Try again</button>
                                </TableCell>
                            </TableRow>
                        ) : gated ? (
                            // ✅ Free tier: do NOT show list at all
                            <TableRow>
                                <TableCell colSpan={6} className="h-24 text-center text-xs text-foreground/55">
                                    {totalCount > 0
                                        ? `Breach list is Pro-only. You have ${totalCount} breach${totalCount === 1 ? "" : "es"} detected.`
                                        : "No breaches found."}
                                </TableCell>
                            </TableRow>
                        ) : breaches.length > 0 ? (
                            breaches.map((ub) => {
                                const breach = ub.breach;
                                if (!breach) return null;

                                const name =
                                    (breach.raw)?.title ||
                                    (breach)?.name ||
                                    breach.domain ||
                                    "Unknown service";

                                const exposed = breach.data_classes ?? [];
                                const firstFew = exposed.slice(0, 3);
                                const extraCount = exposed.length - firstFew.length;

                                const severity = severityLabel(breach);

                                return (
                                    <TableRow key={ub.id}>
                                        <TableCell className="align-top">
                                            <div className="flex flex-col gap-0.5">
                                                <span className="text-sm font-normal text-foreground">{name}</span>
                                                {breach.domain && (
                                                    <span className="text-xs text-foreground/55">{breach.domain}</span>
                                                )}
                                            </div>
                                        </TableCell>

                                        <TableCell className="align-top">
                                            <div className="flex flex-col gap-0.5">
                                                <span className="text-sm text-foreground">{ub.service?.name || ub.service?.domain || "Unknown account"}</span>
                                                {ub.email && <span className="text-xs text-foreground/55">{ub.email}</span>}
                                            </div>
                                        </TableCell>

                                        <TableCell className="align-top text-sm text-foreground/60">
                                            {breach.breach_date ? formatDate(breach.breach_date) : "Unknown"}
                                        </TableCell>

                                        <TableCell className="align-top">
                                            {exposed.length === 0 ? (
                                                <span className="text-xs text-foreground/55">Not specified</span>
                                            ) : (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {firstFew.map((dc) => (
                                                        <span
                                                            key={dc}
                                                            className="text-[11px] text-foreground/60"
                                                        >
                                                            {dc}
                                                        </span>
                                                    ))}
                                                    {extraCount > 0 && (
                                                        <span className="text-[11px] text-foreground/55">+{extraCount} more</span>
                                                    )}
                                                </div>
                                            )}
                                        </TableCell>

                                        <TableCell className="align-top">
                                            <div className="flex items-center gap-2">
                                                <div className={`h-1.5 w-1.5 rounded-full ${
                                                    severity.label === 'Critical' ? 'bg-red-500' :
                                                    severity.label === 'High' ? 'bg-orange-500' :
                                                    severity.label === 'Medium' ? 'bg-yellow-500' :
                                                    'bg-primary'
                                                }`} />
                                                <span className="text-xs text-foreground/60">{severity.label}</span>
                                            </div>
                                        </TableCell>

                                        <TableCell className="align-top text-right">
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                className="h-7 px-3 text-[11px] border border-foreground/10 bg-card hover:border-foreground/20 hover:bg-foreground/[0.03]"
                                                onClick={() => {
                                                    setUserBreachId(ub.id);
                                                    setOpen(true);
                                                }}
                                            >
                                                View details
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                );
                            })
                        ) : (
                            <TableRow>
                                <TableCell colSpan={6} className="h-24 text-center text-xs text-foreground/55">
                                    {check?.state === "ok"
                                        ? "No breaches found for your accounts"
                                        : check?.state === "failed"
                                            ? "Couldn't check breaches"
                                            : "Breaches not checked yet"}
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>

            {/* Breaches for a connected address where we didn't find the account in the inbox */}
            {!gated && (inboxBreaches.length > 0 || userBreachesQueryResult?.inboxBreachesError) && (
                <div className="mt-6 border-t border-foreground/10 pt-4">
                    <h3 className="text-sm font-medium text-foreground">Your email in other breaches</h3>
                    {userBreachesQueryResult?.inboxBreachesError ? (
                        <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">Couldn&apos;t load the other breaches for your email addresses. Reload to try again.</p>
                    ) : (
                        <ul className="mt-2 space-y-2">
                            {inboxBreaches.map((ib) => {
                                const b = ib.breach;
                                const name = (b?.raw as { title?: string } | null)?.title || b?.name || b?.domain || "Unknown breach";
                                return (
                                    <li key={ib.id} className="flex flex-col gap-2 rounded-lg border border-foreground/10 p-3 sm:flex-row sm:items-center sm:justify-between">
                                        <div className="min-w-0">
                                            <p className="text-sm text-foreground">
                                                {ib.email} was in the <span className="font-medium">{name}</span> breach{b?.breach_date ? ` (${formatDate(b.breach_date)})` : ""}.
                                            </p>
                                            <p className="text-xs text-foreground/55">
                                                We didn&apos;t find this account in your inbox.{(b?.data_classes ?? []).length ? ` Exposed: ${(b?.data_classes ?? []).slice(0, 3).join(", ").toLowerCase()}.` : ""}
                                            </p>
                                        </div>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            className="shrink-0 text-xs"
                                            disabled={!b?.domain || addAccount.isPending}
                                            title={b?.domain ? `Add ${b.domain} as an account` : "This breach doesn't name a website"}
                                            onClick={() => addAccount.mutate(ib.id)}
                                        >
                                            Add as account
                                        </Button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            )}

            <BreachDetailsSheet userBreachId={userBreachId} open={open} onOpenChangeAction={setOpen} />
        </div>
    );
}
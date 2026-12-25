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
import { Pill, type PillTone } from "@/components/app/surface";

function severityLabel(breach: Breach): { label: string; tone: PillTone } {
    const pwn = breach.pwn_count ?? 0;
    const sensitive = breach.is_sensitive === true;

    if (sensitive && pwn >= 10_000_000) {
        return { label: "Critical", tone: "danger" };
    }
    if (sensitive || pwn >= 1_000_000) {
        return { label: "High", tone: "danger" };
    }
    if (pwn > 0) {
        return { label: "Medium", tone: "warning" };
    }
    return { label: "Low", tone: "neutral" };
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

    const checkNote =
        check?.state === "failed" ? (
            <span className="text-amber-700 dark:text-amber-400">
                Couldn&apos;t check breaches for {check.failedInboxes.filter(Boolean).join(", ") || "your inbox"}. We&apos;ll try again automatically; this isn&apos;t the same as &quot;no breaches&quot;.
            </span>
        ) : check?.state === "not_checked" ? (
            <>Breaches haven&apos;t been checked yet for {check.uncheckedInboxes.filter(Boolean).join(", ") || "your inbox"}. Run a scan to check them.</>
        ) : (
            "Public breaches that include your accounts."
        );

    return (
        <section className="flex h-full min-h-[300px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <header className="space-y-1 border-b border-border px-5 py-4 sm:px-6">
                <h2 className="text-[15px] font-semibold text-foreground">Recent breaches</h2>
                <p className="text-sm text-foreground/55">{checkNote}</p>
            </header>

            {showUpgradeBanner && (
                <div className="flex flex-col gap-1 border-b border-border bg-muted/30 px-5 py-3.5 text-sm text-foreground/65 sm:px-6">
                    <p>
                        We found <strong className="font-semibold tabular-nums text-foreground">{totalCount}</strong> breaches linked to your data.{" "}
                        <UpgradeTrigger reason="generic" className="font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground/60">
                            Upgrade
                        </UpgradeTrigger>{" "}
                        to delete the breached accounts and get alerted when new breaches hit.
                    </p>
                </div>
            )}

            <div className="flex flex-1 flex-col">
                <Table className="min-w-[640px]">
                    <TableHeader>
                        <TableRow className="border-border hover:bg-transparent">
                            <TableHead className="w-[25%] pl-5 sm:pl-6 h-10 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Breach</TableHead>
                            <TableHead className="w-[20%] h-10 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Your account</TableHead>
                            <TableHead className="w-[12%] h-10 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Date</TableHead>
                            <TableHead className="w-[23%] h-10 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Data exposed</TableHead>
                            <TableHead className="w-[10%] h-10 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Severity</TableHead>
                            <TableHead className="w-[10%] pr-5 text-right sm:pr-6 h-10 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50"><span className="sr-only">Actions</span></TableHead>
                        </TableRow>
                    </TableHeader>

                    <TableBody>
                        {isLoading ? (
                            <TableRowsSkeleton rows={4} columns={6} />
                        ) : loadFailed ? (
                            <TableRow className="hover:bg-transparent">
                                <TableCell colSpan={6} className="h-32 text-center text-sm text-foreground/55">
                                    Couldn&apos;t load your breaches.{" "}
                                    <button className="font-medium text-foreground underline underline-offset-4" onClick={() => refetch()}>Try again</button>
                                </TableCell>
                            </TableRow>
                        ) : gated ? (
                            // Free tier: do NOT show list at all
                            <TableRow className="hover:bg-transparent">
                                <TableCell colSpan={6} className="h-32 whitespace-normal text-center text-sm text-foreground/55">
                                    {totalCount > 0
                                        ? `The breach list is included with Pro. You have ${totalCount} breach${totalCount === 1 ? "" : "es"} detected.`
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
                                    <TableRow key={ub.id} className="border-border">
                                        <TableCell className="py-3.5 pl-5 align-top sm:pl-6">
                                            <div className="flex flex-col gap-0.5">
                                                <span className="text-sm font-medium text-foreground">{name}</span>
                                                {breach.domain && (
                                                    <span className="text-xs text-foreground/50">{breach.domain}</span>
                                                )}
                                            </div>
                                        </TableCell>

                                        <TableCell className="py-3.5 align-top">
                                            <div className="flex flex-col gap-0.5">
                                                <span className="text-sm text-foreground">{ub.service?.name || ub.service?.domain || "Unknown account"}</span>
                                                {ub.email && <span className="truncate text-xs text-foreground/50">{ub.email}</span>}
                                            </div>
                                        </TableCell>

                                        <TableCell className="py-3.5 align-top text-sm tabular-nums text-foreground/60">
                                            {breach.breach_date ? formatDate(breach.breach_date) : "Unknown"}
                                        </TableCell>

                                        <TableCell className="whitespace-normal py-3.5 align-top">
                                            {exposed.length === 0 ? (
                                                <span className="text-xs text-foreground/50">Not specified</span>
                                            ) : (
                                                <span className="text-xs leading-relaxed text-foreground/60">
                                                    {firstFew.join(", ")}
                                                    {extraCount > 0 && <span className="text-foreground/45"> +{extraCount} more</span>}
                                                </span>
                                            )}
                                        </TableCell>

                                        <TableCell className="py-3.5 align-top">
                                            <Pill tone={severity.tone}>{severity.label}</Pill>
                                        </TableCell>

                                        <TableCell className="py-3.5 pr-5 text-right align-top sm:pr-6">
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                className="h-8 bg-card"
                                                onClick={() => {
                                                    setUserBreachId(ub.id);
                                                    setOpen(true);
                                                }}
                                            >
                                                Details
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                );
                            })
                        ) : (
                            <TableRow className="hover:bg-transparent">
                                <TableCell colSpan={6} className="h-32 text-center text-sm text-foreground/55">
                                    {inboxBreaches.length > 0
                                        ? inboxBreaches.some((ib) => ib.connected)
                                            ? "None of your breaches matched an account we found. They're listed below."
                                            : "Your email's breaches are listed below. Connect your inbox to find the accounts behind them."
                                        : check?.state === "ok"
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

            {/* Breaches for a connected address, or the sign-up address, where we didn't find the account in the inbox */}
            {!gated && (inboxBreaches.length > 0 || userBreachesQueryResult?.inboxBreachesError) && (
                <div className="border-t border-border">
                    <p className="px-5 pb-1 pt-5 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50 sm:px-6">Your email in other breaches</p>
                    {userBreachesQueryResult?.inboxBreachesError ? (
                        <p className="px-5 pb-5 pt-2 text-sm text-amber-700 dark:text-amber-400 sm:px-6">Couldn&apos;t load the other breaches for your email addresses. Reload to try again.</p>
                    ) : (
                        <ul className="divide-y divide-border">
                            {inboxBreaches.map((ib) => {
                                const b = ib.breach;
                                const name = (b?.raw as { title?: string } | null)?.title || b?.name || b?.domain || "Unknown breach";
                                return (
                                    <li key={ib.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                                        <div className="min-w-0 space-y-0.5">
                                            <p className="break-words text-sm text-foreground">
                                                {ib.email} was in the <span className="font-medium">{name}</span> breach{b?.breach_date ? ` (${formatDate(b.breach_date)})` : ""}.
                                            </p>
                                            <p className="text-sm text-foreground/55">
                                                {ib.connected ? "We didn't find this account in your inbox." : "Connect this inbox to see if you still have the account."}{(b?.data_classes ?? []).length ? ` Exposed: ${(b?.data_classes ?? []).slice(0, 3).join(", ").toLowerCase()}.` : ""}
                                            </p>
                                        </div>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            className="shrink-0 self-start bg-card sm:self-auto"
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
        </section>
    );
}

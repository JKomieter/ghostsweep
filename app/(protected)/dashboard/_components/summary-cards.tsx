import { useQuery } from "@tanstack/react-query";
import { formatCents } from "@/lib/subscriptions";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { PlanResponse } from "@/lib/plans";
import { Skeleton } from "@/components/ui/skeleton";


// Always two decimals: subscription totals are averaged to monthly and can have more
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

type RecentFind = { id: string; type: string; amount: number; service_name: string | null; email_date: string | null };

// One panel, hairline-divided cells, quiet labels, big figures. Each cell opens its page.
// Colour only marks meaning, never decoration.
function StatCell({ label, value, sub, href, tone = "default" }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href: string; tone?: "default" | "success" }) {
    return (
        <Link
            href={href}
            className="group flex h-full flex-col justify-between gap-6 bg-card p-5 transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-6"
        >
            <span className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">{label}</span>
                <ChevronRight className="h-4 w-4 text-foreground/25 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground/50" aria-hidden />
            </span>
            <span className="space-y-1">
                <span className={`block text-3xl font-semibold tracking-tight tabular-nums ${tone === "success" ? "text-primary" : "text-foreground"}`}>
                    {value}
                </span>
                {sub && <span className="block text-xs text-foreground/50">{sub}</span>}
            </span>
        </Link>
    );
}

export default function SummaryCards() {
    const { data, status } = useQuery({
        queryKey: ["dashboard-overview"],
        queryFn: async () => {
            const res = await fetch("/api/dashboard/overview");
            if (!res.ok) throw new Error("Network response was not ok");
            return res.json();
        },
        staleTime: 5 * 60 * 1000,
    });

    const { data: planData } = useQuery<PlanResponse>({
        queryKey: ["plan"],
        queryFn: async () => {
            const res = await fetch("/api/plan");
            if (!res.ok) throw new Error("Failed to fetch plan");
            return res.json();
        },
    });

    const isLoading = status === "pending";
    const failed = status === "error";
    // All money from the API is integer cents (lib/subscriptions.ts, lib/found-values.ts)
    const valueCents: number = data?.valueCents ?? 0;
    const subsCount: number = data?.subscriptionsCount ?? 0;
    const subsMonthlyCents: number = data?.subscriptionsMonthlyCents ?? 0;
    const newsletters = data?.newsletters ?? 0;
    const accounts = data?.accounts ?? 0;
    const show = (v: React.ReactNode) =>
        isLoading ? <Skeleton className="inline-block h-8 w-24 align-middle" /> : failed ? <span className="text-base font-medium text-foreground/55">Couldn&apos;t load</span> : v;
    const recent = data?.recent ?? [];

    return (
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            {/* gap-px over the border colour draws the hairlines between cells */}
            <div className="grid grid-cols-1 gap-px bg-border min-[420px]:grid-cols-2 lg:grid-cols-4">
                <StatCell
                    label="Value found"
                    value={show(formatCents(valueCents))}
                    tone={valueCents > 0 ? "success" : "default"}
                    href="/dashboard/value-recovery"
                    sub={
                        planData?.current_plan === "free" && valueCents > 0 && !isLoading && !failed ? (
                            <span className="font-medium text-primary">Unlock to claim</span>
                        ) : undefined
                    }
                />
                <StatCell
                    label="Subscriptions"
                    value={show(<>{formatCents(subsMonthlyCents)}<span className="text-base font-medium text-foreground/45">/mo</span></>)}
                    sub={!isLoading && !failed ? `${subsCount.toLocaleString()} active` : undefined}
                    href="/dashboard/subscriptions"
                />
                <StatCell label="Newsletters" value={show(newsletters.toLocaleString())} href="/dashboard/newsletters" />
                <StatCell label="Accounts" value={show(accounts.toLocaleString())} href="/dashboard/accounts" />
            </div>

            {/* Recent finds */}
            <div className="border-t border-border px-5 py-5 sm:px-6">
                <p className="mb-3 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Recent finds</p>
                {isLoading ? (
                    <div className="space-y-2.5">
                        <Skeleton className="h-3.5 w-full max-w-md" />
                        <Skeleton className="h-3.5 w-4/5 max-w-sm" />
                        <Skeleton className="h-3.5 w-3/5 max-w-xs" />
                    </div>
                ) : recent.length === 0 ? (
                    <p className="text-sm text-foreground/50">No recent finds</p>
                ) : (
                    <ul className="divide-y divide-border">
                        {recent.map((item: RecentFind) => (
                            <li key={item.id} className="flex items-baseline justify-between gap-4 py-2 text-sm first:pt-0 last:pb-0">
                                <span className="min-w-0 truncate text-foreground/80">
                                    {item.service_name ? <span className="font-medium text-foreground">{item.service_name} </span> : null}
                                    <span className="capitalize">{item.type.replace("_", " ")}</span>
                                    {item.email_date && (
                                        <span className="text-foreground/45">
                                            {" · received "}
                                            {new Date(item.email_date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                                        </span>
                                    )}
                                </span>
                                <span className="shrink-0 font-medium tabular-nums text-foreground">{usd.format(item.amount / 100)}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    );
}

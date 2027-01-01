"use client";

import { NO_MONEY, formatMoney, formatSum, hasMoney, hasTotal, type MoneySum } from "@/lib/money";
import { useQuery } from "@tanstack/react-query";
import { X, ArrowRight, Loader2 } from "lucide-react";
import { useState, useMemo } from "react";
import { useCheckout } from "@/hooks/use-checkout";
import { ANNUAL_MONTHLY_EQUIVALENT, PAID_PLANS, type PlanResponse } from "@/lib/plans";
import { scanHeadline } from "@/lib/scan-pitch";
import { planMakesUpgradeOffer } from "@/lib/next-steps";
import type { ProgressResponse } from "@/app/api/dashboard/progress/route";
import { PROGRESS_QUERY_KEY } from "./next_step_plan";
import DeletionMixNote from "./deletion_mix_note";
import { UpgradeTrigger } from "./upgrade_paywall";

type PlanData = PlanResponse;

// One recommended plan, not three side by side: a choice between similar buttons led people to
// buy the wrong one. The other plans are a click away in the upgrade dialog, which explains each.
const RECOMMENDED = PAID_PLANS.sentinel;

type ValueItem = { id: string; amount_cents: number; currency: string | null; type: string; service_name: string | null; locked: boolean };

// app/api/dashboard/overview: the same numbers the dashboard cards and Settings show
type OverviewData = {
    value: MoneySum;
    newsletters: number;
    accounts: number;
};

type LatestSweepData = {
    sweepId: string | null;
    status: "pending" | "processing" | "completed" | "failed" | "cancelled" | null;
    servicesFound?: number;
    breachesFound?: number;
    completedAt?: string | null;
};

export default function FreemiumUpgradeTeaser() {
    const [dismissed, setDismissed] = useState(false);
    const { startCheckout, pendingPlan } = useCheckout("dashboard_teaser");

    // Fetch plan
    const { data: planData } = useQuery<PlanData>({
        queryKey: ["plan"],
        queryFn: async () => {
            const res = await fetch("/api/plan");
            if (!res.ok) throw new Error("Failed to fetch plan");
            return res.json();
        },
    });

    // Fetch overview stats
    const { data: overviewData } = useQuery<OverviewData>({
        queryKey: ["dashboard-overview"],
        queryFn: async () => {
            const res = await fetch("/api/dashboard/overview");
            if (!res.ok) throw new Error("Failed to fetch overview");
            return res.json();
        },
    });

    // Fetch latest sweep (includeRead so the teaser survives the sweep being marked as seen)
    const { data: sweepData } = useQuery<LatestSweepData>({
        queryKey: ["latestSweep", "includeRead"],
        queryFn: async () => {
            const res = await fetch("/api/sweep/status/latest?includeRead=true");
            if (!res.ok) throw new Error("Failed to fetch sweep");
            return res.json();
        },
    });

    // The biggest finds, for the blurred preview: amounts show, where they are doesn't (withheld server-side)
    const showValue = planData?.current_plan === "free" && hasMoney(overviewData?.value ?? NO_MONEY);
    const { data: valueData } = useQuery<{ values: ValueItem[] }>({
        queryKey: ["value-recovery", "teaser"],
        queryFn: async () => {
            const res = await fetch("/api/dashboard/value-recovery?view=recoverable&sort=value");
            if (!res.ok) throw new Error("Failed to fetch values");
            return res.json();
        },
        enabled: showValue,
    });
    const topFinds = (valueData?.values ?? []).filter((v) => v.amount_cents > 0).slice(0, 3);

    // The same breach count as the dashboard and the upgrade dialog (lib/breaches.ts)
    const { data: breachData } = useQuery<{ total: number | null }>({
        queryKey: ["user_breaches"],
        queryFn: async () => {
            const res = await fetch("/api/user_breaches");
            if (!res.ok) throw new Error("Failed to fetch breaches");
            return res.json();
        },
        enabled: planData?.current_plan === "free",
    });

    // One offer at a time: when the next-step plan is making its offer, this one steps aside
    const { data: progress } = useQuery<ProgressResponse>({
        queryKey: PROGRESS_QUERY_KEY,
        queryFn: async () => {
            const res = await fetch("/api/dashboard/progress");
            if (!res.ok) throw new Error("Failed to load progress");
            return res.json();
        },
        staleTime: 60_000,
        enabled: planData?.current_plan === "free",
    });

    // Check if dismissed from sessionStorage (derived, not effect-based)
    const isDismissedFromStorage = useMemo(() => {
        if (typeof window === "undefined" || !sweepData?.sweepId) return false;
        const dismissedKey = `freemium_teaser_dismissed_${sweepData.sweepId}`;
        return sessionStorage.getItem(dismissedKey) === "true";
    }, [sweepData?.sweepId]);

    const handleDismiss = () => {
        setDismissed(true);
        if (sweepData?.sweepId) {
            sessionStorage.setItem(`freemium_teaser_dismissed_${sweepData.sweepId}`, "true");
        }
    };

    // Only show for free users after sweep is completed
    // const isBusterAudited = planData?.current_plan === "buster" && (planData?.scan_credits_remaining ?? 0) === 0;
    const isFree = planData?.current_plan === "free";
    const sweepCompleted = sweepData?.status === "completed";
    const hasData = hasMoney(overviewData?.value ?? NO_MONEY) ||
                   (overviewData?.newsletters || 0) > 0 ||
                   (overviewData?.accounts || 0) > 0;

    if (!isFree || !sweepCompleted || !hasData || dismissed || isDismissedFromStorage || planMakesUpgradeOffer(progress?.plan)) {
        return null;
    }

    const value = overviewData?.value ?? NO_MONEY;
    const headline = scanHeadline({ accounts: overviewData?.accounts ?? 0, breaches: breachData?.total ?? null, value });
    return (
        <section className="relative overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <button
                onClick={handleDismiss}
                className="absolute right-3 top-3 rounded-md p-2 text-foreground/60 transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
                aria-label="Dismiss"
            >
                <X className="h-4 w-4" />
            </button>

            <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-12">
                <div className="min-w-0 pr-8 lg:pr-0">
                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">Free scan complete</p>
                    {headline && (
                        <p className="mt-3 text-sm font-medium text-foreground/70">{headline}</p>
                    )}
                    {/* Money first: recovering cash converts better than privacy */}
                    {hasMoney(value) ? (
                        <>
                            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                                We found{" "}
                                <span className="tabular-nums text-primary">{hasTotal(value) ? formatSum(value) : value.unknown}</span>{" "}
                                {hasTotal(value) ? "in gift cards and credits" : value.unknown === 1 ? "gift card or credit" : "gift cards and credits"}. Unlock to see where.
                            </h2>
                            {topFinds.length > 0 && (
                                <ul className="mt-5 max-w-md divide-y divide-border rounded-lg border border-border" aria-label="Your biggest finds">
                                    {topFinds.map((v) => (
                                        <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                                            {v.locked || !v.service_name ? (
                                                <span className="select-none blur-sm text-foreground/70" aria-label="Hidden until you upgrade">
                                                    Hidden merchant name
                                                </span>
                                            ) : (
                                                <span className="truncate text-foreground">{v.service_name}</span>
                                            )}
                                            <span className="font-medium tabular-nums text-primary">
                                                {formatMoney(v.amount_cents, v.currency)}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            <p className="mt-4 max-w-xl text-foreground/60">
                                Upgrade to see where each one is and get every code. The Deep Audit also searches 5 years of email for more.
                            </p>
                        </>
                    ) : (
                        <>
                            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">Want the full picture?</h2>
                            <p className="mt-2 max-w-xl text-foreground/60">
                                Your free scan checked the last 2 years of email for gift cards and rewards. The Deep Audit covers 5 years.
                            </p>
                        </>
                    )}
                </div>

                <table className="w-full self-start text-sm">
                    <thead>
                        <tr className="text-left">
                            <th className="pb-3 font-normal" />
                            <th className="pb-3 text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">Quick Scan</th>
                            <th className="pb-3 text-xs font-medium uppercase tracking-[0.12em] text-primary">Deep Audit</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border border-t border-border">
                        {[
                            ["Accounts", "Up to 20 years", "Up to 20 years"],
                            ["Gift cards and subscriptions", "2 years", "5 years"],
                            ["Results", "Preview", "Everything unlocked"],
                        ].map(([label, free, pro]) => (
                            <tr key={label}>
                                <td className="py-3 pr-3 text-foreground/60">{label}</td>
                                <td className="py-3 pr-3 text-foreground/60">{free}</td>
                                <td className="py-3 font-medium text-foreground">{pro}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <DeletionMixNote className="mx-6 mb-6 sm:mx-8 sm:mb-8" />

            {/* One recommended plan, straight to Stripe checkout; the rest are in the upgrade dialog */}
            <div className="flex flex-col gap-4 border-t border-border bg-muted/30 px-6 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
                <button
                    type="button"
                    onClick={() => startCheckout(RECOMMENDED.id)}
                    disabled={pendingPlan !== null}
                    className="group inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
                >
                    {pendingPlan === RECOMMENDED.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {RECOMMENDED.cta} · {ANNUAL_MONTHLY_EQUIVALENT}
                    {pendingPlan !== RECOMMENDED.id && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />}
                </button>
                <div className="space-y-1 text-sm text-foreground/60 sm:text-right">
                    <p>{RECOMMENDED.price} billed yearly. Unlimited deletion requests by email, follow-ups and daily breach checks.</p>
                    <UpgradeTrigger reason="generic" className="font-medium text-foreground/70 underline decoration-foreground/25 underline-offset-4 hover:text-foreground">
                        Compare plans: monthly or a one-time pass
                    </UpgradeTrigger>
                </div>
            </div>
        </section>
    );
}

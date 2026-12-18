// app/dashboard/billing/page.tsx
export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import Link from "next/link";
import { cn } from "@/lib/utils";
import CheckoutForm from "../_components/checkout";
import { ANNUAL_SAVINGS_PERCENT, PAID_PLANS, scanCreditsLabel } from "@/lib/plans";
import { busterCreditUntil, resolvePlan } from "@/lib/entitlements";
import { billingPathForPlan } from "@/lib/pending-plan";
import TrackFunnelEvent from "@/components/track-funnel-event";
import Testimonials from "@/components/testimonials";
import { TESTIMONIALS } from "@/lib/testimonials";
import { ShieldCheck, CalendarClock, Zap, Check } from "lucide-react";

type PlanTab = "buster" | "pro" | "sentinel";

type PageProps = {
    searchParams?: Promise<{ plan?: string; canceled?: string }>;
};

// Display styling per tab; names, prices and features come from lib/plans.ts
const PLAN_BADGES: Record<PlanTab, { badge: string | null; badgeStyle: string }> = {
    buster: { badge: null, badgeStyle: "" },
    pro: { badge: null, badgeStyle: "" },
    sentinel: { badge: `Best value · save ${ANNUAL_SAVINGS_PERCENT}%`, badgeStyle: "bg-primary text-primary-foreground" },
};

function formatDate(d: string) {
    try {
        return new Date(d).toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
        });
    } catch {
        return d;
    }
}

export default async function BillingPage({ searchParams }: PageProps) {
    const params = await searchParams;

    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();

    if (!user) redirect("/login");

    const { data: sub } = await supabase
        .from("user_subscriptions")
        .select("current_plan, renews_at, scan_credits_remaining, last_payment_at")
        .eq("user_id", user.id)
        .maybeSingle();

    console.log("User visited billing page:", JSON.stringify(sub));

    const currentPlan = resolvePlan(sub);
    const isPro = currentPlan === "pro";
    const isSentinel = currentPlan === "sentinel";
    const isBuster = currentPlan === "buster";
    const isPaid = isPro || isBuster || isSentinel;
    const renewsAt = sub?.renews_at ?? null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const creditsRemaining = (sub as any)?.scan_credits_remaining ?? 0;
    const wasCanceled = params?.canceled === "true";
    const creditUntil = busterCreditUntil(sub);

    // Selected tab from URL (?plan=buster|pro|sentinel, or marketing names monthly|annual), default Annual
    const tabFromUrl = billingPathForPlan(params?.plan)?.split("plan=")[1];
    const selectedTab: PlanTab =
        tabFromUrl === "buster" || tabFromUrl === "pro" ? tabFromUrl : "sentinel";

    const planConfig = { ...PAID_PLANS[selectedTab], ...PLAN_BADGES[selectedTab] };

    return (
        <main className="min-h-screen flex items-center justify-center bg-background px-4 py-8">
            <div className="w-full max-w-xl mx-auto rounded-lg border border-foreground/10 bg-card p-6 md:p-8 space-y-8">
                {/* Header */}
                <header className="space-y-2">
                    <h1 className="text-3xl font-medium tracking-tight text-foreground">
                        GhostSweep Billing
                    </h1>
                    <p className="text-sm text-foreground/60">
                        Manage your plan and billing details.
                    </p>
                </header>

                {/* Canceled notice */}
                {wasCanceled && !isPaid && (
                    <TrackFunnelEvent event={{ name: "checkout_canceled", props: { plan: selectedTab } }} />
                )}
                {wasCanceled && !isPaid && (
                    <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-4">
                        <p className="text-sm text-amber-700 dark:text-amber-300">
                            Checkout was canceled. You can try again whenever you&apos;re ready.
                        </p>
                    </div>
                )}

                {/* Already on a paid plan */}
                {isPaid ? (
                    <section className="rounded-lg border border-foreground/10 bg-card p-6 space-y-4">
                        <div className="flex items-start gap-3">
                            <div className="mt-0.5 rounded-md bg-emerald-500/20 p-2.5 text-emerald-600 dark:text-emerald-400">
                                <ShieldCheck className="h-5 w-5" />
                            </div>
                            <div className="flex-1">
                                <p className="text-sm font-normal text-foreground">
                                    {isBuster
                                        ? `You own the ${PAID_PLANS.buster.name} (one-time purchase)`
                                        : isSentinel
                                        ? `You're on GhostSweep ${PAID_PLANS.sentinel.name}`
                                        : `You're on GhostSweep ${PAID_PLANS.pro.name}`}
                                </p>

                                {isBuster ? (
                                    <div className="mt-2 flex items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 w-fit">
                                        <Zap className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                                        <span className="text-xs text-amber-700 dark:text-amber-300">
                                            {scanCreditsLabel(creditsRemaining)} remaining
                                        </span>
                                    </div>
                                ) : renewsAt ? (
                                    <p className="mt-2 text-xs text-foreground/60 flex items-center gap-2">
                                        <CalendarClock className="h-4 w-4" />
                                        Renews on{" "}
                                        <span className="font-normal text-foreground">
                                            {formatDate(renewsAt)}
                                        </span>
                                    </p>
                                ) : (
                                    <p className="mt-2 text-xs text-foreground/60 flex items-center gap-2">
                                        <CalendarClock className="h-4 w-4" />
                                        No renewal date on file.
                                    </p>
                                )}

                                {/* Buster upsell */}
                                {isBuster && (
                                    <div className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-2">
                                        <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                            Want unlimited deletions &amp; scans?
                                        </p>
                                        <p className="text-xs text-foreground/50">
                                            Upgrade to {PAID_PLANS.pro.name} ({PAID_PLANS.pro.price}{PAID_PLANS.pro.period}) or {PAID_PLANS.sentinel.name} ({PAID_PLANS.sentinel.price}{PAID_PLANS.sentinel.period}) for
                                            unlimited deletion requests with automatic follow-ups, unlimited scans, and a monthly ghost report.
                                        </p>
                                        {creditUntil && (
                                            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                                                What you paid for your {PAID_PLANS.buster.name} comes off your first payment if you upgrade by{" "}
                                                {formatDate(creditUntil)}.
                                            </p>
                                        )}
                                        <div className="flex gap-2 pt-1 flex-wrap">
                                            <Link
                                                href="/dashboard/billing?plan=sentinel"
                                                className="inline-flex items-center justify-center rounded-md px-3 py-2 text-xs bg-primary text-primary-foreground hover:bg-primary/90 transition font-medium"
                                            >
                                                {PAID_PLANS.sentinel.name} — {PAID_PLANS.sentinel.price}{PAID_PLANS.sentinel.period}
                                            </Link>
                                            <Link
                                                href="/dashboard/billing?plan=pro"
                                                className="inline-flex items-center justify-center rounded-md px-3 py-2 text-xs border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition"
                                            >
                                                {PAID_PLANS.pro.name} — {PAID_PLANS.pro.price}{PAID_PLANS.pro.period}
                                            </Link>
                                        </div>
                                    </div>
                                )}

                                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                                    <Link
                                        href="/dashboard"
                                        className={cn(
                                            "inline-flex items-center justify-center rounded-md px-3 py-2 text-sm",
                                            "bg-card hover:bg-foreground/[0.03] border border-foreground/10 hover:border-foreground/20 text-foreground"
                                        )}
                                    >
                                        Back to dashboard
                                    </Link>
                                    <Link
                                        href="/support/report"
                                        className={cn(
                                            "inline-flex items-center justify-center rounded-md px-3 py-2 text-sm",
                                            "bg-card hover:bg-foreground/[0.03] border border-foreground/10 hover:border-foreground/20 text-emerald-600 dark:text-emerald-400"
                                        )}
                                    >
                                        Billing help
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </section>
                ) : (
                    <>
                        {/* Plan tabs */}
                        <div className="flex rounded-lg border border-foreground/10 bg-card p-1 text-xs gap-1">
                            {(["sentinel", "pro", "buster"] as PlanTab[]).map((tab) => {
                                const isActive = selectedTab === tab;
                                const p = PAID_PLANS[tab];
                                const label = `${p.shortName} · ${p.price}${p.period === "one-time" ? "" : p.period}`;
                                return (
                                    <Link
                                        key={tab}
                                        href={`/dashboard/billing?plan=${tab}`}
                                        className={cn(
                                            "flex-1 text-center px-2 py-1.5 rounded-md transition-colors whitespace-nowrap",
                                            isActive
                                                ? tab === "buster"
                                                    ? "bg-amber-500/20 text-amber-700 dark:text-amber-300 font-medium"
                                                    : tab === "sentinel"
                                                    ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-medium"
                                                    : "bg-foreground text-background font-medium"
                                                : "text-foreground/50 hover:text-foreground/80"
                                        )}
                                    >
                                        {label}
                                    </Link>
                                );
                            })}
                        </div>

                        {/* Plan summary card */}
                        <section
                            className={cn(
                                "rounded-lg border p-6 space-y-4",
                                selectedTab === "buster"
                                    ? "border-amber-500/25 bg-amber-500/5"
                                    : selectedTab === "sentinel"
                                    ? "border-emerald-500/30 bg-emerald-500/5"
                                    : "border-foreground/10 bg-card"
                            )}
                        >
                            <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <p className={cn(
                                        "text-sm font-medium",
                                        selectedTab === "buster" ? "text-amber-700 dark:text-amber-300"
                                        : selectedTab === "sentinel" ? "text-emerald-600 dark:text-emerald-400"
                                        : "text-foreground"
                                    )}>
                                        {planConfig.name}
                                    </p>
                                    {selectedTab === "buster" && (
                                        <span className="rounded-md px-2 py-0.5 text-xs font-bold bg-amber-500 text-black">
                                            One-Time
                                        </span>
                                    )}
                                    {planConfig.badge && (
                                        <span className={cn(
                                            "rounded-md px-2 py-0.5 text-xs font-bold",
                                            planConfig.badgeStyle
                                        )}>
                                            {planConfig.badge}
                                        </span>
                                    )}
                                </div>
                                <p className={cn(
                                    "mt-1 text-3xl font-mono font-medium tabular-nums",
                                    selectedTab === "buster" ? "text-amber-700 dark:text-amber-400"
                                    : selectedTab === "sentinel" ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-foreground"
                                )}>
                                    {planConfig.price}
                                    <span className="text-base text-foreground/55 ml-1">
                                        {planConfig.period}
                                    </span>
                                </p>
                                <p className="mt-1 text-xs text-foreground/50">{planConfig.note} · {planConfig.description}</p>
                            </div>

                            <div className="h-px bg-foreground/5" />

                            <div className="space-y-2">
                                <p className="text-xs font-medium text-foreground/35">
                                    What you get
                                </p>
                                <ul className="space-y-2">
                                    {planConfig.features.map((f) => (
                                        <li key={f} className="flex items-start gap-2 text-xs text-foreground/60">
                                            <Check className={cn(
                                                "h-3.5 w-3.5 shrink-0 mt-0.5",
                                                selectedTab === "buster" ? "text-amber-700 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"
                                            )} />
                                            {f}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </section>

                        <Testimonials testimonials={TESTIMONIALS} compact />

                        {/* Checkout */}
                        <section className="space-y-3">
                            <p className="text-sm text-foreground/60">
                                You&apos;re upgrading to{" "}
                                <span className="font-medium text-foreground">
                                    {planConfig.name}
                                    {" — "}
                                    {planConfig.price}
                                    {planConfig.period !== "one-time" ? " " + planConfig.period : "(one-time)"}
                                </span>
                                .
                            </p>
                            <CheckoutForm plan={selectedTab} />
                        </section>

                        <footer className="text-[11px] text-foreground/35">
                            Payments processed securely by Stripe. GhostSweep never stores your card
                            details.{selectedTab !== "buster" && " Cancel anytime."}
                        </footer>
                    </>
                )}
            </div>
        </main>
    );
}

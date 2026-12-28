// app/dashboard/billing/page.tsx
export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import Link from "next/link";
import { cn } from "@/lib/utils";
import CheckoutForm from "../_components/checkout";
import DeletionMixNote from "../_components/deletion_mix_note";
import { ANNUAL_SAVINGS_PERCENT, BUSTER_DELETION_REQUESTS, PAID_PLANS, PERSONAL_USE_NOTE, scanCreditsLabel } from "@/lib/plans";
import { busterCreditUntil, resolvePlan } from "@/lib/entitlements";
import { billingTab } from "@/lib/pending-plan";
import TrackFunnelEvent from "@/components/track-funnel-event";
import Testimonials from "@/components/testimonials";
import { TESTIMONIALS } from "@/lib/testimonials";
import { ShieldCheck, CalendarClock, Zap, Check, ArrowRight, Info, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageShell, PageHeader, Panel, Pill, DetailList } from "@/components/app/surface";

type PlanTab = "buster" | "pro" | "sentinel";

type PageProps = {
    searchParams?: Promise<{ plan?: string; canceled?: string }>;
};

// Display styling per tab; names, prices and features come from lib/plans.ts
const PLAN_BADGES: Record<PlanTab, { badge: string | null }> = {
    buster: { badge: null },
    pro: { badge: null },
    sentinel: { badge: `Best value · save ${ANNUAL_SAVINGS_PERCENT}%` },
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

    // Selected tab from URL (?plan=buster|pro|sentinel, or marketing names monthly|annual), default Monthly
    const selectedTab: PlanTab = billingTab(params?.plan);

    const planConfig = { ...PAID_PLANS[selectedTab], ...PLAN_BADGES[selectedTab] };
    const isOneTime = planConfig.period === "one-time";
    const currentPlanName = isBuster
        ? PAID_PLANS.buster.name
        : isSentinel
        ? PAID_PLANS.sentinel.name
        : PAID_PLANS.pro.name;

    return (
        <PageShell narrow>
            <PageHeader
                eyebrow="Billing"
                title={isPaid ? "Your plan" : "Choose your plan"}
                description="Manage your plan and billing details."
            />

            {/* Canceled notice */}
            {wasCanceled && !isPaid && (
                <TrackFunnelEvent event={{ name: "checkout_canceled", props: { plan: selectedTab } }} />
            )}
            {wasCanceled && !isPaid && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-5 py-4">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                    <p className="text-sm text-amber-800 dark:text-amber-300">
                        Checkout was canceled. You can try again whenever you&apos;re ready.
                    </p>
                </div>
            )}

            {/* Already on a paid plan */}
            {isPaid ? (
                <div className="space-y-6">
                    <Panel flush>
                        <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
                            <div className="flex items-center gap-4">
                                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/[0.08] text-primary">
                                    <ShieldCheck className="h-6 w-6" />
                                </div>
                                <div className="min-w-0 space-y-1">
                                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">
                                        Current plan
                                    </p>
                                    <p className="text-2xl font-semibold tracking-tight text-foreground">
                                        {isBuster ? currentPlanName : `GhostSweep ${currentPlanName}`}
                                    </p>
                                </div>
                            </div>
                            <Pill tone="success" className="self-start sm:self-auto">
                                {isBuster ? "One-time purchase" : "Active"}
                            </Pill>
                        </div>
                        <div className="border-t border-border">
                            <DetailList
                                items={
                                    isBuster
                                        ? [
                                              {
                                                  label: "Scan credits",
                                                  icon: <Zap className="h-4 w-4" />,
                                                  value: (
                                                      <span className="tabular-nums">
                                                          {scanCreditsLabel(creditsRemaining)} remaining
                                                      </span>
                                                  ),
                                              },
                                          ]
                                        : [
                                              {
                                                  label: "Renews on",
                                                  icon: <CalendarClock className="h-4 w-4" />,
                                                  value: renewsAt ? (
                                                      <span className="tabular-nums">{formatDate(renewsAt)}</span>
                                                  ) : (
                                                      <span className="font-normal text-foreground/55">No renewal date on file</span>
                                                  ),
                                              },
                                          ]
                                }
                            />
                        </div>
                    </Panel>

                    {/* Buster upsell */}
                    {isBuster && (
                        <Panel
                            title="Want unlimited deletion requests and scans?"
                            description={`Upgrade to ${PAID_PLANS.pro.name} or ${PAID_PLANS.sentinel.name}.`}
                        >
                            <div className="space-y-5">
                                <p className="text-sm leading-relaxed text-foreground/65">
                                    Unlimited deletion requests by email with automatic follow-ups, unlimited scans, and a monthly ghost report.
                                </p>
                                {creditUntil && (
                                    <p className="rounded-lg bg-primary/[0.06] px-4 py-3 text-sm text-foreground/80">
                                        What you paid for your {PAID_PLANS.buster.name} comes off your first payment if you upgrade by{" "}
                                        <span className="font-medium text-foreground tabular-nums">{formatDate(creditUntil)}</span>.
                                    </p>
                                )}
                                <div className="grid gap-3 sm:grid-cols-2">
                                    {(["sentinel", "pro"] as const).map((id) => {
                                        const p = PAID_PLANS[id];
                                        const featured = id === "sentinel";
                                        return (
                                            <Link
                                                key={id}
                                                href={`/dashboard/billing?plan=${id}`}
                                                className={cn(
                                                    "group flex items-center justify-between gap-4 rounded-lg border px-4 py-3.5 transition-colors",
                                                    featured
                                                        ? "border-primary/30 bg-primary/[0.04] hover:bg-primary/[0.08]"
                                                        : "border-border hover:bg-muted/40"
                                                )}
                                            >
                                                <span className="min-w-0">
                                                    <span className="block text-sm font-medium text-foreground">{p.name}</span>
                                                    <span className="block text-sm tabular-nums text-foreground/55">
                                                        {p.price}
                                                        {p.period}
                                                    </span>
                                                </span>
                                                <ArrowRight
                                                    className={cn(
                                                        "h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5",
                                                        featured ? "text-primary" : "text-foreground/40"
                                                    )}
                                                />
                                            </Link>
                                        );
                                    })}
                                </div>
                            </div>
                        </Panel>
                    )}

                    <div className="flex flex-col gap-2 sm:flex-row">
                        <Button asChild variant="outline">
                            <Link href="/dashboard">Back to dashboard</Link>
                        </Button>
                        <Button asChild variant="ghost">
                            <Link href="/support/report">Billing help</Link>
                        </Button>
                    </div>
                </div>
            ) : (
                <div className="space-y-8">
                    {/* Plan selector */}
                    <nav
                        aria-label="Plan"
                        className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-muted/40 p-1"
                    >
                        {(["pro", "sentinel", "buster"] as PlanTab[]).map((tab) => {
                            const isActive = selectedTab === tab;
                            const p = PAID_PLANS[tab];
                            return (
                                <Link
                                    key={tab}
                                    href={`/dashboard/billing?plan=${tab}`}
                                    aria-current={isActive ? "page" : undefined}
                                    className={cn(
                                        "flex flex-col items-center justify-center rounded-lg px-2 py-2 text-center transition-colors sm:flex-row sm:gap-1.5",
                                        isActive
                                            ? "bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-border"
                                            : "text-foreground/55 hover:text-foreground"
                                    )}
                                >
                                    <span className="text-sm font-medium">{p.shortName}</span>
                                    <span className="text-xs tabular-nums text-foreground/50 sm:text-sm">
                                        {p.price}
                                        {p.period === "one-time" ? "" : p.period}
                                    </span>
                                    {tab === "sentinel" && (
                                        <span className="text-xs font-medium text-primary">Save {ANNUAL_SAVINGS_PERCENT}%</span>
                                    )}
                                </Link>
                            );
                        })}
                    </nav>

                    <div className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
                        {/* Plan summary */}
                        <Panel flush tone={selectedTab === "sentinel" ? "success" : "default"}>
                            <div className="space-y-4 p-6 sm:p-8">
                                <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">
                                        {planConfig.name}
                                    </p>
                                    {isOneTime && <Pill>One-time</Pill>}
                                    {planConfig.badge && <Pill tone="success">{planConfig.badge}</Pill>}
                                </div>
                                <p className="flex items-baseline gap-1.5">
                                    <span className="text-5xl font-semibold tracking-tight tabular-nums text-foreground">
                                        {planConfig.price}
                                    </span>
                                    <span className="text-base text-foreground/50">{planConfig.period}</span>
                                </p>
                                <p className="text-sm leading-relaxed text-foreground/60">
                                    {planConfig.note} · {planConfig.description}
                                </p>
                            </div>
                            <div className="border-t border-border p-6 sm:p-8">
                                <p className="mb-4 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">
                                    What you get
                                </p>
                                <ul className="space-y-3">
                                    {planConfig.features.map((f) => (
                                        <li key={f} className="flex items-start gap-3 text-sm text-foreground/75">
                                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                                            {f}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </Panel>

                        {/* Checkout */}
                        <Panel className="self-start">
                            <div className="space-y-5">
                                <div className="space-y-1">
                                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">
                                        You&apos;re upgrading to
                                    </p>
                                    <p className="text-lg font-semibold tracking-tight text-foreground">{planConfig.name}</p>
                                    <p className="text-sm tabular-nums text-foreground/60">
                                        {planConfig.price}
                                        {isOneTime ? " (one-time)" : " " + planConfig.period}
                                    </p>
                                </div>
                                <DeletionMixNote busterRequests={selectedTab === "buster" ? BUSTER_DELETION_REQUESTS : undefined} />
                                <CheckoutForm plan={selectedTab} />
                                <div className="flex items-start gap-2.5 border-t border-border pt-4">
                                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground/40" />
                                    <p className="text-xs leading-relaxed text-foreground/50">
                                        Payments processed securely by Stripe. GhostSweep never stores your card
                                        details.{selectedTab !== "buster" && " Cancel anytime."}
                                    </p>
                                </div>
                            </div>
                        </Panel>
                    </div>

                    <p className="text-sm text-foreground/60">{PERSONAL_USE_NOTE}</p>

                    <Testimonials testimonials={TESTIMONIALS} compact />
                </div>
            )}
        </PageShell>
    );
}

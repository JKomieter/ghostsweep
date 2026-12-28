"use client";

import { formatCents } from "@/lib/subscriptions";
import { breachCountLabel, type BreachCheckStatus } from "@/lib/breaches";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, FileText, Ghost, Gift, Loader2, Lock, Shield } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCheckout } from "@/hooks/use-checkout";
import { ANNUAL_MONTHLY_EQUIVALENT, ANNUAL_SAVINGS_PERCENT, BUSTER_REFUND_NOTE, CHECKOUT_REASSURANCE, FREE_ACCOUNT_PREVIEW, PAID_PLANS, PERSONAL_USE_NOTE, type PaidPlanId, type PlanResponse } from "@/lib/plans";
import { trackFunnel } from "@/lib/analytics";
import { scanHeadline } from "@/lib/scan-pitch";
import DeletionMixNote from "./deletion_mix_note";

export type PaywallReason = "report" | "accounts" | "value" | "deletions" | "ghost_report" | "generic";

const COPY: Record<PaywallReason, { title: string; subtitle: string }> = {
    report: {
        title: "Unlock your Privacy Report",
        subtitle: "Get a downloadable PDF of every account, breach and shadow profile tied to your email — plus the tools to clean them up.",
    },
    accounts: {
        title: "See every account holding your data",
        subtitle: "Your free scan only shows a preview. Unlock the full list and delete the accounts you don't use.",
    },
    // Used when the scan found no claimable money; with money found, the title names the amount (see below)
    value: {
        title: "Claim the gift cards and rewards in your inbox",
        subtitle: "Unlock every code, PIN and redemption link your scan found.",
    },
    deletions: {
        title: "Send unlimited deletion requests",
        subtitle: "Pro sends unlimited deletion requests from your own Gmail or Outlook, follows up automatically when a company goes quiet, and gives you a PDF record of every request.",
    },
    ghost_report: {
        title: "Get your monthly ghost report",
        subtitle: "Each month, Pro shows what's new: accounts found since your last scan, new breaches, subscription price rises, gift cards about to expire, and deletions confirmed.",
    },
    generic: {
        title: "Finish cleaning up your digital footprint",
        subtitle: "Unlock everything your scan found and the tools to clean it up.",
    },
};

type OverviewData = { valueCents: number; accounts: number };
type BreachSummary = { total: number | null; check: BreachCheckStatus };

type PaywallContextValue = { openPaywall: (reason?: PaywallReason) => void };

const PaywallContext = createContext<PaywallContextValue | null>(null);

export function usePaywall() {
    const ctx = useContext(PaywallContext);
    if (!ctx) throw new Error("usePaywall must be used inside <PaywallProvider>");
    return ctx;
}

export function PaywallProvider({ children }: { children: ReactNode }) {
    const [reason, setReason] = useState<PaywallReason | null>(null);
    const openPaywall = useCallback((r: PaywallReason = "generic") => {
        setReason(r);
        trackFunnel({ name: "paywall_opened", props: { reason: r } });
    }, []);
    const value = useMemo(() => ({ openPaywall }), [openPaywall]);

    return (
        <PaywallContext.Provider value={value}>
            {children}
            <UpgradePaywall reason={reason} onClose={() => setReason(null)} />
        </PaywallContext.Provider>
    );
}

function UpgradePaywall({ reason, onClose }: { reason: PaywallReason | null; onClose: () => void }) {
    const open = reason !== null;
    const { startCheckout, pendingPlan } = useCheckout(`paywall:${reason ?? "generic"}`);

    // Personalise the pitch with what this user's own scan found
    const { data: overview } = useQuery<OverviewData>({
        queryKey: ["dashboard-overview"],
        queryFn: async () => {
            const res = await fetch("/api/dashboard/overview");
            if (!res.ok) throw new Error("Failed to fetch overview");
            return res.json();
        },
        enabled: open,
    });
    // The same breach count as the dashboard and Accounts (lib/breaches.ts)
    const { data: breaches } = useQuery<BreachSummary>({
        queryKey: ["user_breaches"],
        queryFn: async () => {
            const res = await fetch("/api/user_breaches");
            if (!res.ok) throw new Error("Failed to fetch breaches");
            return res.json();
        },
        enabled: open,
    });

    // Money is the strongest reason to upgrade: lead with the user's own total whenever there is one
    const claimable = Math.round((overview?.valueCents ?? 0) / 100);
    const accountsFound = overview?.accounts ?? 0;
    // The general and deletion prompts lead with everything this user's scan found
    const headline = scanHeadline({ accounts: accountsFound, breaches: breaches?.total ?? null, valueCents: overview?.valueCents ?? 0 });
    const personal =
        headline && (reason === "generic" || reason === "deletions")
            ? {
                  title: headline,
                  subtitle:
                      reason === "deletions"
                          ? COPY.deletions.subtitle
                          : `Unlock everything, let us email deletion requests for you, and get daily breach checks. From ${ANNUAL_MONTHLY_EQUIVALENT}.`,
              }
            : null;
    const copy =
        reason === "value" && claimable > 0
            ? {
                  title: `$${claimable.toLocaleString()} found — unlock to claim it`,
                  subtitle: "Get every code, PIN and redemption link, plus the rest of what your scan found.",
              }
            : reason === "accounts" && accountsFound > FREE_ACCOUNT_PREVIEW
              ? {
                    title: `${accountsFound.toLocaleString()} accounts hold your data. You've seen ${FREE_ACCOUNT_PREVIEW}.`,
                    subtitle: "Unlock the full list, see which ones were breached, and let us email deletion requests for you.",
                }
              : personal ?? COPY[reason ?? "generic"];

    const stats = [
        { icon: Ghost, value: overview?.accounts ?? 0, label: "accounts found", tone: "text-purple-600 dark:text-purple-400" },
        { icon: Shield, value: breaches ? breachCountLabel(breaches.total, breaches.check) : "…", label: "breaches", tone: "text-red-600 dark:text-red-400" },
        {
            icon: Gift,
            value: overview?.valueCents ? formatCents(overview.valueCents) : 0,
            label: "unclaimed value",
            tone: "text-emerald-600 dark:text-emerald-400",
        },
    ].filter((s) => s.value);

    const busy = pendingPlan !== null;

    // Buster owners (e.g. out of credits) can't buy Buster again — offer Pro Monthly vs Annual instead
    const { data: planData } = useQuery<PlanResponse>({
        queryKey: ["plan"],
        queryFn: async () => {
            const res = await fetch("/api/plan");
            if (!res.ok) throw new Error("Failed to fetch plan");
            return res.json();
        },
        enabled: open,
    });
    const ownsBuster = planData?.current_plan === "buster";
    const busterCreditUntil = ownsBuster ? planData?.buster_credit_until ?? null : null;

    return (
        <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
            <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader className="text-left">
                    <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/15">
                        {reason === "report" ? (
                            <FileText className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                            <Lock className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                        )}
                    </div>
                    <DialogTitle className="text-xl">{copy.title}</DialogTitle>
                    <DialogDescription>{copy.subtitle}</DialogDescription>
                </DialogHeader>

                {stats.length > 0 && (
                    <div className="rounded-lg border border-foreground/10 bg-foreground/[0.03] p-4">
                        <p className="mb-3 text-xs font-medium text-foreground/50">
                            Your scan found
                        </p>
                        <div className="grid grid-cols-3 gap-3">
                            {stats.map(({ icon: Icon, value, label, tone }) => (
                                <div key={label}>
                                    <div className={cn("flex items-center gap-1.5 text-2xl font-semibold", tone)}>
                                        <Icon className="h-4 w-4 shrink-0" />
                                        {typeof value === "number" ? value.toLocaleString() : value}
                                    </div>
                                    <div className="text-xs text-foreground/55">{label}</div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {open && <DeletionMixNote />}

                {busterCreditUntil && (
                    <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-300">
                        What you paid for your {PAID_PLANS.buster.name} comes off your first payment if you upgrade by{" "}
                        {new Date(busterCreditUntil).toLocaleDateString(undefined, { month: "long", day: "numeric" })}.
                    </p>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {/* Annual first: the best value, and subscribers on it stay far longer than monthly ones.
                        Shown per month, since leading with the yearly total put people off. */}
                    <PlanCard
                        planId="sentinel"
                        featured
                        badge={`Best value · save ${ANNUAL_SAVINGS_PERCENT}%`}
                        perMonth={ANNUAL_MONTHLY_EQUIVALENT}
                        cta={`${PAID_PLANS.sentinel.cta} — ${PAID_PLANS.sentinel.price}${PAID_PLANS.sentinel.period}`}
                        onSelect={startCheckout}
                        pendingPlan={pendingPlan}
                    />
                    <PlanCard
                        planId="pro"
                        cta={`${PAID_PLANS.pro.cta} — ${PAID_PLANS.pro.price}${PAID_PLANS.pro.period}`}
                        onSelect={startCheckout}
                        pendingPlan={pendingPlan}
                    />
                </div>

                {!ownsBuster && (
                <button
                    type="button"
                    onClick={() => startCheckout("buster")}
                    disabled={busy}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-foreground/20 px-4 py-2.5 text-sm text-foreground/70 transition hover:bg-foreground/[0.03] disabled:opacity-60"
                >
                    {pendingPlan === "buster" && <Loader2 className="h-4 w-4 animate-spin" />}
                    Just want a one-off cleanup? {PAID_PLANS.buster.name} — {PAID_PLANS.buster.price} once
                </button>
                )}
                {!ownsBuster && (
                    <p className="-mt-2 text-center text-[11px] text-foreground/45">{BUSTER_REFUND_NOTE}</p>
                )}

                <p className="text-center text-xs text-foreground/50">
                    {CHECKOUT_REASSURANCE}
                    <br />
                    {PERSONAL_USE_NOTE}
                </p>
            </DialogContent>
        </Dialog>
    );
}

function PlanCard({
    planId,
    featured = false,
    badge = "Most popular",
    perMonth,
    cta,
    onSelect,
    pendingPlan,
}: {
    planId: PaidPlanId;
    featured?: boolean;
    badge?: string;
    /** Shown as the headline price instead of the plan's own, e.g. Annual as "$7.41/mo" */
    perMonth?: string;
    cta: string;
    onSelect: (plan: PaidPlanId) => void;
    pendingPlan: PaidPlanId | null;
}) {
    const plan = PAID_PLANS[planId];
    const isPending = pendingPlan === planId;

    return (
        <div
            className={cn(
                "relative flex flex-col rounded-lg border p-5",
                featured ? "border-emerald-500 ring-1 ring-emerald-500 bg-emerald-500/[0.04]" : "border-foreground/10"
            )}
        >
            {featured && (
                <span className="absolute -top-2.5 left-5 inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">
                    {badge}
                </span>
            )}
            <div className="text-sm font-semibold text-foreground">{plan.name}</div>
            <div className="mt-1 flex items-baseline gap-1">
                <span className="text-3xl font-semibold tracking-tight text-foreground">{perMonth ? perMonth.replace("/mo", "") : plan.price}</span>
                <span className="text-sm text-foreground/55">{perMonth ? "/mo" : plan.period}</span>
            </div>
            <p className="mt-0.5 text-xs text-foreground/55">
                {perMonth ? `${plan.price} billed yearly. Cancel anytime.` : plan.note}
            </p>
            <ul className="mt-4 mb-5 flex-1 space-y-2">
                {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-foreground/80">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        {f}
                    </li>
                ))}
            </ul>
            <Button
                onClick={() => onSelect(planId)}
                disabled={pendingPlan !== null}
                variant={featured ? "default" : "outline"}
                className={cn(featured && "bg-primary text-primary-foreground hover:bg-primary/90")}
            >
                {isPending ? (
                    <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Redirecting…
                    </>
                ) : (
                    cta
                )}
            </Button>
        </div>
    );
}

/**
 * Drop-in replacement for an upgrade <Link>: opens the paywall (one click to Stripe) instead of
 * navigating to the billing page. Renders a span so it can wrap a <Button> without nesting buttons.
 */
export function UpgradeTrigger({
    reason = "generic",
    className,
    children,
}: {
    reason?: PaywallReason;
    className?: string;
    children: ReactNode;
}) {
    const { openPaywall } = usePaywall();
    return (
        <span
            role="button"
            tabIndex={0}
            className={cn("cursor-pointer", className)}
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openPaywall(reason);
            }}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openPaywall(reason);
                }
            }}
        >
            {children}
        </span>
    );
}

/** Thrown by client fetches when the API answers 402 UPGRADE_REQUIRED — catch it and open the paywall. */
export class UpgradeRequiredError extends Error {
    constructor() {
        super("Upgrade required");
        this.name = "UpgradeRequiredError";
    }
}

export function throwIfUpgradeRequired(res: Response) {
    if (res.status === 402) throw new UpgradeRequiredError();
}

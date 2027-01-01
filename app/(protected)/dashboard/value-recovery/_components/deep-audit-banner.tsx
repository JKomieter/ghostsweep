"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, Clock, Search, TrendingUp, Lock, X } from "lucide-react";
import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { UpgradeTrigger } from "../../_components/upgrade_paywall";
import { PAID_PLANS } from "@/lib/plans";
import { NO_MONEY, formatSum, hasTotal, type MoneySum } from "@/lib/money";

type PlanData = {
    current_plan: "free" | "buster" | "pro";
    scan_credits_remaining?: number;
};

type ValueRecoveryData = {
    totalCount: number;
    total: MoneySum;
    previewOnly?: boolean;
};

export default function DeepAuditBanner() {
    const [dismissed, setDismissed] = useState(false);

    // Fetch plan
    const { data: planData } = useQuery<PlanData>({
        queryKey: ["plan"],
        queryFn: async () => {
            const res = await fetch("/api/plan");
            if (!res.ok) throw new Error("Failed to fetch plan");
            return res.json();
        },
    });

    // Fetch value recovery summary
    const { data: valueData } = useQuery<ValueRecoveryData>({
        queryKey: ["value-recovery-summary"],
        queryFn: async () => {
            const res = await fetch("/api/dashboard/value-recovery?summary=true");
            if (!res.ok) throw new Error("Failed to fetch value data");
            return res.json();
        },
    });

    // Check session storage for dismissal
    const isDismissedFromStorage = useMemo(() => {
        if (typeof window === "undefined") return false;
        return sessionStorage.getItem("deep_audit_banner_dismissed") === "true";
    }, []);

    const handleDismiss = () => {
        setDismissed(true);
        sessionStorage.setItem("deep_audit_banner_dismissed", "true");
    };

    const isFree = planData?.current_plan === "free";
    const itemCount = valueData?.totalCount || 0;

    // Only show for free users who have found some items
    if (!isFree || dismissed || isDismissedFromStorage) {
        return null;
    }

    const found = valueData?.total ?? NO_MONEY;

    return (
        <section className="relative overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <button
                type="button"
                onClick={handleDismiss}
                className="absolute right-3 top-3 rounded-md p-2 text-foreground/60 transition hover:bg-foreground/[0.05] hover:text-foreground/70"
                aria-label="Dismiss"
            >
                <X className="h-4 w-4" />
            </button>

            <div className="space-y-2 p-6 pr-12 sm:p-8 sm:pr-14">
                <p className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">
                    <Search className="h-3.5 w-3.5" />
                    Quick Scan complete
                </p>
                <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                    We found <span className="tabular-nums">{itemCount}</span> items from the last 2 years
                </h2>
                <p className="max-w-2xl text-base text-foreground/60">
                    Want us to go deeper? Our Deep Audit scans back 5 years.
                </p>
            </div>

            {/* Comparison: gap-px over the border colour draws the hairline between cells */}
            <div className="grid gap-px border-y border-border bg-border md:grid-cols-2">
                <div className="space-y-3 bg-card p-6 sm:px-8">
                    <p className="inline-flex items-center gap-2 text-sm font-medium text-foreground/70">
                        <Clock className="h-4 w-4 text-foreground/60" />
                        Quick Scan (Free)
                    </p>
                    <ul className="space-y-2 text-sm text-foreground/60">
                        <li>Last 2 years of emails</li>
                        <li>Gift card, receipt and subscription emails</li>
                        <li>
                            Found: <span className="font-medium tabular-nums text-foreground">{itemCount} items</span>
                        </li>
                    </ul>
                </div>

                <div className="space-y-3 bg-primary/[0.03] p-6 sm:px-8">
                    <p className="inline-flex items-center gap-2 text-sm font-medium text-primary">
                        <Lock className="h-4 w-4" />
                        Deep Audit (Buster &amp; Pro)
                    </p>
                    <ul className="space-y-2 text-sm text-foreground/75">
                        <li className="flex items-center gap-2">
                            <Check className="h-4 w-4 shrink-0 text-primary" />
                            <span><span className="font-medium text-foreground">5 years</span> of email history</span>
                        </li>
                        <li className="flex items-center gap-2">
                            <Check className="h-4 w-4 shrink-0 text-primary" />
                            Every code &amp; redemption link unlocked
                        </li>
                        {hasTotal(found) && (
                            <li className="flex items-center gap-2">
                                <TrendingUp className="h-4 w-4 shrink-0 text-primary" />
                                <span>
                                    <span className="font-medium tabular-nums text-foreground">{formatSum(found)}</span>{" "}
                                    <span className="text-foreground/60">already found, ready to claim</span>
                                </span>
                            </li>
                        )}
                    </ul>
                </div>
            </div>

            <div className="flex flex-col items-start gap-3 p-6 sm:flex-row sm:items-center sm:px-8">
                <UpgradeTrigger reason="generic">
                    <Button className="gap-2">
                        Unlock everything
                        <ArrowRight className="h-4 w-4" />
                    </Button>
                </UpgradeTrigger>
                <p className="text-sm text-foreground/60">
                    From {PAID_PLANS.buster.price} one-time or {PAID_PLANS.pro.price}{PAID_PLANS.pro.period}
                </p>
            </div>
        </section>
    );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
    AlertTriangle,
    Clock,
    Lock,
    ShieldAlert,
    Info,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import ServiceLogo from "@/components/service-logo";
import { UpgradeTrigger } from "./upgrade_paywall";

type UrgencyTeaser = {
    id: string;
    name: string;
    domain: string | null;
    logoUrl: string | null;
    breached: boolean;
    emailCount: number;
    lastSeenAt: string | null;
    riskLevel?: "high" | "medium" | "low";
    /** Why it's risky (lib/risk-score), most important first */
    riskReasons?: string[];
};

type UrgencyResponse = {
    currentPlan: string; // "free" | "pro" | ...
    gated: boolean;
    freeLimit: number;

    totals: {
        totalServices: number;
        breached: number;
        stillEmailing: number;
        inactive1y: number;
        unknownOrLowSignal: number;
        oldestYear: number | null;
    };

    topRiskTeasers: UrgencyTeaser[];

    // optional (free users)
    monitoringEndsAt: string | null;
};

function formatMonthYear(iso: string | null) {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

/** Why an account is in the high-risk list. */
function riskReason(t: UrgencyTeaser) {
    if (t.riskReasons?.length) return t.riskReasons.slice(0, 2).join(" · ");
    if (t.breached) return "Breached";
    const since = formatMonthYear(t.lastSeenAt);
    return since ? `No email since ${since}` : "No recent activity";
}

function formatCountdown(iso: string | null) {
    if (!iso) return null;
    const end = new Date(iso).getTime();
    if (Number.isNaN(end)) return null;
    const ms = end - Date.now();
    if (ms <= 0) return "now";
    const hrs = Math.floor(ms / (1000 * 60 * 60));
    const mins = Math.floor((ms - hrs * 3600_000) / 60_000);
    if (hrs <= 0) return `${mins}m`;
    return `${hrs}h ${mins}m`;
}

function riskCopy(totals: UrgencyResponse["totals"]) {
    // pick the scariest line
    if (totals.breached > 0) {
        return {
            title: `${totals.breached} breached account${totals.breached === 1 ? "" : "s"} detected`,
            desc: "Breached accounts are the highest takeover risk. Prioritize these first.",
            tone: "danger" as const,
            icon: ShieldAlert,
        };
    }
    if (totals.inactive1y > 0) {
        return {
            title: `${totals.inactive1y} account${totals.inactive1y === 1 ? "" : "s"} unused for over a year`,
            desc: "Old accounts are easy to forget and hard to recover if compromised.",
            tone: "warn" as const,
            icon: AlertTriangle,
        };
    }
    if (totals.stillEmailing > 0) {
        return {
            title: `${totals.stillEmailing} service${totals.stillEmailing === 1 ? "" : "s"} still emailing you`,
            desc: "These are active data relationships. Review what stays and what gets removed.",
            tone: "info" as const,
            icon: Info,
        };
    }
    return {
        title: `Footprint discovered: ${totals.totalServices}`,
        desc: "Next step: run a scan and start cleaning up accounts you don’t need.",
        tone: "info" as const,
        icon: Info,
    };
}

export default function DashboardUrgencyPanel() {
    const { data, status, error, refetch } = useQuery<UrgencyResponse>({
        queryKey: ["urgency", "dashboard"],
        queryFn: async () => {
            const res = await fetch("/api/urgency", { cache: "no-store" });
            const j = (await res.json().catch(() => ({}))) as UrgencyResponse;

            if (!res.ok) {
                const msg =
                    typeof (j as any)?.error === "string"
                        ? (j as any).error
                        : "Failed to load urgency data";
                throw new Error(msg);
            }
            return j;
        },
        staleTime: 60_000,
        refetchOnWindowFocus: false,
    });

    const { data: planData } = useQuery<{ current_plan: string }>({
        queryKey: ["plan"],
        queryFn: async () => {
            const res = await fetch("/api/plan");
            if (!res.ok) throw new Error("Failed to fetch plan");
            return res.json();
        },
    });

    const isLoading = status === "pending";
    const isError = status === "error";

    const totals = data?.totals;
    const gated = Boolean(data?.gated);
    const freeLimit = data?.freeLimit ?? 10;
    const totalServices = totals?.totalServices ?? 0;

    const hiddenCount =
        gated && typeof totals?.totalServices === "number"
            ? Math.max(0, totals.totalServices - freeLimit)
            : 0;

    const countdown = formatCountdown(data?.monitoringEndsAt ?? null);
    const banner = totals ? riskCopy(totals) : null;
    const BannerIcon = banner?.icon ?? Info;

    return (
        <div className="rounded-lg border border-foreground/10 bg-card p-6 space-y-6">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                    <div className="text-sm font-medium text-foreground">Risk Snapshot</div>
                    <div className="text-xs text-foreground/55">
                        {isLoading ? "—" : "Critical accounts requiring attention"}
                    </div>
                </div>

                {!isLoading && !isError ? (
                    gated ? (
                        <UpgradeTrigger reason="accounts">
                            <Button size="sm" className="h-8 rounded-md border-0 bg-foreground text-background hover:bg-foreground/90 transition-colors">
                                <Lock className="h-3.5 w-3.5 mr-1.5" />
                                Upgrade to Pro →
                            </Button>
                        </UpgradeTrigger>
                    ) : (
                        <Link href="/dashboard/accounts">
                            <Button size="sm" variant="ghost" className="h-8 text-foreground/60 hover:text-foreground hover:bg-foreground/5">
                                View all →
                            </Button>
                        </Link>
                    )
                ) : null}
            </div>

            {/* Loading / Error */}
            {isLoading ? (
                <SkeletonGroup label="Loading risk snapshot" className="space-y-3">
                    <div className="rounded-lg border border-foreground/10 bg-card p-5 space-y-2.5">
                        <Skeleton className="h-4 w-56 max-w-full" />
                        <Skeleton className="h-3 w-80 max-w-full" />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <div key={i} className="rounded-lg border border-foreground/10 bg-card p-4 space-y-3">
                                <Skeleton className="h-3 w-24" />
                                <Skeleton className="h-7 w-14" />
                            </div>
                        ))}
                    </div>
                </SkeletonGroup>
            ) : isError ? (
                <div className="rounded-lg border border-foreground/10 bg-card p-6">
                    <div className="text-sm text-foreground/80">Failed to load</div>
                    <div className="mt-1 text-xs text-foreground/55">
                        {(error as any)?.message ?? "Unknown error"}
                    </div>
                    <div className="mt-4">
                        <Button size="sm" variant="ghost" className="text-foreground/60 hover:text-foreground" onClick={() => refetch()}>
                            Retry
                        </Button>
                    </div>
                </div>
            ) : !totals ? (
                <div className="rounded-lg border border-foreground/10 bg-card p-6 text-sm text-foreground/55">
                    No data. Connect email to begin.
                </div>
            ) : (
                <>
                    {/* Main urgency banner */}
                    <div
                        className={[
                            "rounded-lg border p-5 animate-content-in",
                            banner?.tone === "danger"
                                ? "border-red-500/10 bg-red-500/5"
                                : banner?.tone === "warn"
                                    ? "border-amber-500/10 bg-amber-500/5"
                                    : "border-emerald-500/10 bg-emerald-500/5",
                        ].join(" ")}
                    >
                        <div className="flex items-start justify-between gap-4">
                            <div className="space-y-2">
                                <div className="text-sm font-medium text-foreground">{banner?.title}</div>
                                <div className="text-xs text-foreground/50 leading-relaxed">{banner?.desc}</div>

                                {/* Free urgency hook */}
                                {gated && countdown ? (
                                    <div className="mt-3 inline-flex items-center gap-2 rounded-md border border-foreground/10 bg-foreground/5 px-3 py-1.5 text-[11px] text-foreground/60">
                                        <Clock className="h-3 w-3" />
                                        Ends in <span className="font-medium text-foreground/80">{countdown}</span>
                                    </div>
                                ) : null}
                            </div>

                            {gated ? (
                                <UpgradeTrigger reason="accounts" className="shrink-0">
                                    <Button size="sm" className="h-8 rounded-md border-0 bg-foreground text-background hover:bg-foreground/90">
                                        Unlock
                                    </Button>
                                </UpgradeTrigger>
                            ) : null}
                        </div>
                    </div>

                    {/* Key numbers grid */}
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <StatCard label="Accounts found" value={totalServices.toLocaleString()} />
                        <StatCard
                            label="Breached"
                            value={totals.breached.toLocaleString()}
                            tone={totals.breached > 0 ? "danger" : "muted"}
                        />
                        <StatCard
                            label="Unused 1+ yr"
                            value={totals.inactive1y.toLocaleString()}
                            tone={totals.inactive1y > 0 ? "warn" : "muted"}
                        />
                        <StatCard
                            label="Still emailing"
                            value={totals.stillEmailing.toLocaleString()}
                        />
                    </div>

                    {/* Teasers */}
                    <div className="space-y-3">
                        <div className="flex items-center justify-between gap-3">
                            <div className="text-xs text-foreground/55">
                                High-risk accounts
                            </div>

                            {gated ? (
                                <Badge variant="outline" className="border-foreground/10 bg-foreground/5 text-foreground/50 text-[10px] font-normal">
                                    {hiddenCount.toLocaleString()} hidden
                                </Badge>
                            ) : (
                                totals.oldestYear ? (
                                    <Badge variant="outline" className="border-foreground/10 bg-foreground/5 text-foreground/50 text-[10px] font-normal">
                                        oldest: {totals.oldestYear}
                                    </Badge>
                                ) : null
                            )}
                        </div>

                        <div className="space-y-2">
                            {(data?.topRiskTeasers ?? []).length === 0 ? (
                                <div className="rounded-lg border border-foreground/10 bg-card p-4 text-xs text-foreground/55">
                                    {totalServices > 0 ? "No breached or unused accounts. Nice." : "No accounts yet"}
                                </div>
                            ) : (
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {(data?.topRiskTeasers ?? []).map((t) => (
                                        <div
                                            key={t.id}
                                            className="flex items-center gap-3 rounded-lg border border-foreground/10 bg-card p-3 transition-all hover:border-foreground/20 hover:bg-foreground/[0.03]"
                                        >
                                            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-foreground/10 bg-white p-1.5 dark:bg-foreground/90">
                                                <ServiceLogo
                                                    src={t.logoUrl}
                                                    domain={t.domain}
                                                    name={t.name}
                                                    initials={2}
                                                    className="rounded-md"
                                                    fallbackClassName="text-foreground/60 dark:text-background/70"
                                                />
                                            </div>

                                            <div className="min-w-0 flex-1">
                                                <div className="text-sm font-medium text-foreground truncate">{t.name}</div>
                                                <div className="text-[11px] text-foreground/55 truncate mt-0.5">
                                                    {t.domain ?? "—"}
                                                </div>
                                            </div>

                                            <span
                                                className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                                                    t.breached
                                                        ? "border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400"
                                                        : "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                                                }`}
                                            >
                                                {riskReason(t)}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Locked hint rows */}
                            {gated ? (
                                <div className="mt-3 rounded-lg border border-foreground/10 bg-card px-4 py-3">
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-2 text-xs text-foreground/55">
                                            <Lock className="h-3 w-3" />
                                            {hiddenCount.toLocaleString()} more hidden
                                        </div>
                                        <UpgradeTrigger reason="accounts">
                                            <Button size="sm" className="h-7 text-xs rounded-md border-0 bg-foreground text-background hover:bg-foreground/90">
                                        Upgrade
                                            </Button>
                                        </UpgradeTrigger>
                                    </div>
                                </div>
                            ) : null}
                        </div>
                    </div>

                    {/* Bottom action */}
                    <div className="flex items-center justify-between gap-3">
                        <div className="text-xs text-foreground/55">
                            {gated ? (
                                <>
                                    You’re only seeing a preview. Unlock the full list to start deletions and tracking.
                                </>
                            ) : (
                                <>
                                    You have visibility — now prioritize the risky accounts and start cleanup.
                                </>
                            )}
                        </div>

                        {gated ? (
                            <UpgradeTrigger reason="accounts">
                                <Button className="bg-foreground text-background hover:bg-foreground/90">
                                    Upgrade Now
                                </Button>
                            </UpgradeTrigger>
                        ) : (
                            <Link href="/dashboard/accounts">
                                <Button variant="ghost" className="border border-foreground/10 bg-card hover:border-foreground/20 hover:bg-foreground/[0.03]">
                                    Go to accounts
                                </Button>
                            </Link>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}

function StatCard({
    label,
    value,
    tone = "muted",
}: {
    label: string;
    value: string;
    tone?: "muted" | "warn" | "danger";
}) {
    const indicatorClass =
        tone === "danger"
            ? "bg-red-500"
            : tone === "warn"
                ? "bg-amber-500"
                : "bg-foreground/20";

    return (
        <div className="rounded-lg border border-foreground/10 bg-card p-4">
            <div className="flex items-start justify-between">
                <div className="text-xs font-medium text-foreground/55">{label}</div>
                <div className={`h-1 w-1 rounded-full ${indicatorClass}`} />
            </div>
            <div className="mt-2 text-2xl font-mono font-medium tabular-nums text-foreground">{value}</div>
        </div>
    );
}
"use client";

// The monthly ghost report (Pro): what changed in the user's footprint each month. Other plans see what
// it covers and the upgrade.
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, Ghost, History, Gift, TrendingUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { PageShell, PageHeader, Panel, EmptyState } from "@/components/app/surface";
import { isQuietMonth, nextReportDate, reportMonth, type GhostReport } from "@/lib/ghost-report";
import { usePaywall, UpgradeRequiredError, throwIfUpgradeRequired } from "../_components/upgrade_paywall";

const money = (cents: number) =>
    (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 });
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

const COVERS = [
    { icon: Ghost, text: "New accounts tied to your email" },
    { icon: AlertTriangle, text: "New breaches involving your accounts" },
    { icon: TrendingUp, text: "Subscriptions that went up in price" },
    { icon: Gift, text: "Gift cards and credits about to expire" },
    { icon: CheckCircle2, text: "Deletion requests companies confirmed" },
];

export default function GhostReportPage() {
    const { openPaywall } = usePaywall();
    const [selected, setSelected] = useState<string | null>(null);

    const { data, status, error } = useQuery<{ reports: GhostReport[] }>({
        queryKey: ["ghost_reports"],
        queryFn: async () => {
            const res = await fetch("/api/ghost_reports");
            throwIfUpgradeRequired(res);
            if (!res.ok) throw new Error("Couldn't load your reports");
            return res.json();
        },
        retry: (count, e) => !(e instanceof UpgradeRequiredError) && count < 2,
    });

    const reports = data?.reports ?? [];
    const report = reports.find((r) => r.id === selected) ?? reports[0];

    return (
        <PageShell narrow>
            <PageHeader
                eyebrow="Monthly report"
                title="Ghost report"
                description="Once a month, everything that changed in your digital footprint."
            />

            {status === "pending" ? (
                <div className="space-y-4">
                    <Skeleton className="h-48 w-full rounded-xl" />
                    <Skeleton className="h-32 w-full rounded-xl" />
                </div>
            ) : error instanceof UpgradeRequiredError ? (
                <Panel flush>
                    <div className="space-y-2 p-6 sm:p-8">
                        <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">Pro</p>
                        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                            Your footprint changes every month. Pro keeps track.
                        </h2>
                        <p className="max-w-xl text-base text-foreground/60">
                            On the 1st of each month, Pro sends your ghost report by email and keeps it here:
                        </p>
                    </div>
                    <ul className="divide-y divide-border border-t border-border">
                        {COVERS.map(({ icon: Icon, text }) => (
                            <li key={text} className="flex items-center gap-3 px-6 py-3.5 text-sm text-foreground/80 sm:px-8">
                                <Icon className="h-4 w-4 shrink-0 text-primary" /> {text}
                            </li>
                        ))}
                    </ul>
                    <div className="border-t border-border p-6 sm:px-8">
                        <Button size="lg" onClick={() => openPaywall("ghost_report")}>Get Pro</Button>
                    </div>
                </Panel>
            ) : status === "error" ? (
                <Panel>
                    <EmptyState
                        icon={<AlertTriangle className="h-5 w-5" />}
                        title="Something went wrong"
                        body={(error as Error).message}
                    />
                </Panel>
            ) : !report ? (
                <Panel>
                    <EmptyState
                        icon={<CalendarClock className="h-5 w-5" />}
                        title={
                            <>
                                Your first ghost report arrives{" "}
                                {nextReportDate().toLocaleDateString(undefined, { month: "long", day: "numeric", timeZone: "UTC" })}
                            </>
                        }
                        body="It covers this month: new accounts, breaches, price rises, expiring gift cards and confirmed deletions. We'll email it too."
                    />
                </Panel>
            ) : (
                <div className="space-y-6">
                    {reports.length > 1 && (
                        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                            <div
                                className="inline-flex gap-1 rounded-xl border border-border bg-muted/40 p-1"
                                role="tablist"
                                aria-label="Month"
                            >
                                {reports.map((r) => (
                                    <button
                                        key={r.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={r.id === report.id}
                                        onClick={() => setSelected(r.id)}
                                        className={cn(
                                            "whitespace-nowrap rounded-lg px-3.5 py-1.5 text-sm transition-colors",
                                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                            r.id === report.id
                                                ? "bg-card font-medium text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-border"
                                                : "text-foreground/60 hover:text-foreground",
                                        )}
                                    >
                                        {reportMonth(r.period_start)}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                    <ReportView report={report} />
                </div>
            )}
        </PageShell>
    );
}

function ReportView({ report }: { report: GhostReport }) {
    const d = report.data;
    if (isQuietMonth(d)) {
        return (
            <Panel>
                <EmptyState
                    icon={<CheckCircle2 className="h-5 w-5" />}
                    title={`${reportMonth(report.period_start)}: a quiet month`}
                    body="No new accounts, breaches, price rises or expiring gift cards. Nothing to do."
                />
            </Panel>
        );
    }

    const stats = [
        { label: "New accounts", value: d.newAccounts.count },
        { label: "New breaches", value: d.newBreaches.length, tone: "text-red-600 dark:text-red-400" },
        { label: "Price rises", value: d.priceIncreases.length, tone: "text-amber-700 dark:text-amber-400" },
        { label: "Deletions confirmed", value: d.deletionsConfirmed.length, tone: "text-primary" },
    ];

    return (
        <div className="space-y-6">
            <Panel flush>
                <div className="px-6 pt-6 pb-5 sm:px-8 sm:pt-8">
                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">Report for</p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">{reportMonth(report.period_start)}</h2>
                </div>
                {/* gap-px over the border colour draws the hairlines between cells */}
                <div className="grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-4">
                    {stats.map((s) => (
                        <div key={s.label} className="flex flex-col gap-3 bg-card p-5 sm:p-6">
                            <span className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">{s.label}</span>
                            <span
                                className={cn(
                                    "text-3xl font-semibold tracking-tight tabular-nums",
                                    s.tone && s.value > 0 ? s.tone : "text-foreground",
                                )}
                            >
                                {s.value}
                            </span>
                        </div>
                    ))}
                </div>
                {d.foundCents > 0 && (
                    <div className="flex flex-col gap-2 border-t border-border bg-primary/[0.04] px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
                        <p className="text-sm text-foreground/80">
                            <span className="font-semibold tabular-nums text-foreground">{money(d.foundCents)}</span> in gift cards, credits and refunds found.
                        </p>
                        <Link
                            href="/dashboard/value-recovery"
                            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline underline-offset-4"
                        >
                            Claim it <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                    </div>
                )}
            </Panel>

            {d.newBreaches.length > 0 && (
                <Section icon={AlertTriangle} title="New breaches" tone="text-red-600 dark:text-red-400" action={{ href: "/dashboard/accounts?status=breached", label: "See breached accounts" }}>
                    {d.newBreaches.map((b, i) => (
                        <Row key={i} left={b.service} right={b.breach + (b.passwords ? " · passwords exposed" : "")} />
                    ))}
                </Section>
            )}

            {d.priceIncreases.length > 0 && (
                <Section icon={TrendingUp} title="Price rises" tone="text-amber-700 dark:text-amber-400" action={{ href: "/dashboard/subscriptions", label: "Review subscriptions" }}>
                    {d.priceIncreases.map((p, i) => (
                        <Row
                            key={i}
                            left={p.service}
                            right={`${money(p.oldCents)} → ${money(p.newCents)}${p.frequency ? ` ${p.frequency}` : ""}`}
                        />
                    ))}
                </Section>
            )}

            {d.expiringSoon.length > 0 && (
                <Section icon={Gift} title="Expiring soon" tone="text-primary" action={{ href: "/dashboard/value-recovery", label: "Use them" }}>
                    {d.expiringSoon.map((g, i) => (
                        <Row key={i} left={g.service} right={`${g.cents ? money(g.cents) + " · " : ""}expires ${day(g.date)}`} />
                    ))}
                </Section>
            )}

            {d.newAccounts.count > 0 && (
                <Section icon={Ghost} title={`${d.newAccounts.count} new account${d.newAccounts.count === 1 ? "" : "s"}`} action={{ href: "/dashboard/accounts", label: "See accounts" }}>
                    <p className="px-5 py-4 text-sm leading-relaxed text-foreground/75 sm:px-6">
                        {d.newAccounts.names.join(", ")}
                        {d.newAccounts.count > d.newAccounts.names.length && ` and ${d.newAccounts.count - d.newAccounts.names.length} more`}
                    </p>
                </Section>
            )}

            {(d.deletionsConfirmed.length > 0 || d.deletionsSent > 0) && (
                <Section icon={Trash2} title="Deletions" action={{ href: "/dashboard/accounts?tab=deletions", label: "See requests" }}>
                    {d.deletionsSent > 0 && (
                        <p className="px-5 py-3.5 text-sm text-foreground/75 sm:px-6">
                            <span className="tabular-nums">{d.deletionsSent}</span> deletion request{d.deletionsSent === 1 ? "" : "s"} sent.
                        </p>
                    )}
                    {d.deletionsConfirmed.map((c, i) => (
                        <Row key={i} left={c.service} right={`confirmed deleted ${day(c.date)}`} />
                    ))}
                </Section>
            )}

            {(d.olderFound.accounts > 0 || d.olderFound.breaches > 0) && (
                <Section icon={History} title="Also found in your scans" action={{ href: "/dashboard/accounts", label: "See accounts" }}>
                    {d.olderFound.accounts > 0 && (
                        <Row
                            left={`${d.olderFound.accounts} existing account${d.olderFound.accounts === 1 ? "" : "s"}`}
                            right="Older, or start date unknown"
                        />
                    )}
                    {d.olderFound.breaches > 0 && (
                        <Row
                            left={`${d.olderFound.breaches} past breach${d.olderFound.breaches === 1 ? "" : "es"}`}
                            right={`Public before ${reportMonth(report.period_start)}`}
                        />
                    )}
                </Section>
            )}
        </div>
    );
}

function Section({
    icon: Icon,
    title,
    tone,
    action,
    children,
}: {
    icon: typeof Ghost;
    title: string;
    tone?: string;
    action?: { href: string; label: string };
    children: React.ReactNode;
}) {
    return (
        <Panel
            flush
            title={
                <span className="flex items-center gap-2">
                    <Icon className={cn("h-4 w-4", tone ?? "text-foreground/60")} /> {title}
                </span>
            }
            action={
                action && (
                    <Link
                        href={action.href}
                        className="inline-flex items-center gap-1 text-sm text-foreground/60 transition-colors hover:text-foreground"
                    >
                        <span className="hidden sm:inline">{action.label}</span>
                        <span className="sm:hidden">View</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                )
            }
        >
            <div className="divide-y divide-border">{children}</div>
        </Panel>
    );
}

function Row({ left, right }: { left: string; right: string }) {
    return (
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm sm:px-6">
            <span className="min-w-0 truncate font-medium text-foreground">{left}</span>
            <span className="shrink-0 text-right tabular-nums text-foreground/60">{right}</span>
        </div>
    );
}

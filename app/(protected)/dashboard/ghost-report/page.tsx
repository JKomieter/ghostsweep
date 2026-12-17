"use client";

// The monthly ghost report (Pro): what changed in the user's footprint each month. Other plans see what
// it covers and the upgrade.
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarClock, CheckCircle2, Ghost, Gift, TrendingUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { isQuietMonth, nextReportDate, reportMonth, type GhostReport } from "@/lib/ghost-report";
import { usePaywall, UpgradeRequiredError, throwIfUpgradeRequired } from "../_components/upgrade_paywall";

const money = (cents: number) =>
    (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 });
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

const COVERS = [
    { icon: Ghost, text: "New accounts found since your last scan" },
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
        <main className="min-h-screen bg-background p-4 md:p-10">
            <div className="container mx-auto max-w-4xl space-y-6">
                <header>
                    <h1 className="text-2xl font-medium text-foreground">Ghost report</h1>
                    <p className="mt-1 text-sm text-foreground/60">Once a month, everything that changed in your digital footprint.</p>
                </header>

                {status === "pending" ? (
                    <Skeleton className="h-64 w-full" />
                ) : error instanceof UpgradeRequiredError ? (
                    <section className="rounded-lg border border-foreground/10 bg-card p-6 md:p-8">
                        <h2 className="text-lg font-medium text-foreground">Your footprint changes every month. Pro keeps track.</h2>
                        <p className="mt-1 text-sm text-foreground/60">
                            On the 1st of each month, Pro sends your ghost report by email and keeps it here:
                        </p>
                        <ul className="mt-4 space-y-2 text-sm">
                            {COVERS.map(({ icon: Icon, text }) => (
                                <li key={text} className="flex items-center gap-2 text-foreground/80">
                                    <Icon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> {text}
                                </li>
                            ))}
                        </ul>
                        <Button className="mt-6" onClick={() => openPaywall("ghost_report")}>Get Pro</Button>
                    </section>
                ) : status === "error" ? (
                    <p className="text-sm text-red-600 dark:text-red-400">{(error as Error).message}</p>
                ) : !report ? (
                    <section className="rounded-lg border border-foreground/10 bg-card p-6 md:p-8">
                        <CalendarClock className="h-5 w-5 text-foreground/50" />
                        <h2 className="mt-3 text-lg font-medium text-foreground">
                            Your first ghost report arrives{" "}
                            {nextReportDate().toLocaleDateString(undefined, { month: "long", day: "numeric", timeZone: "UTC" })}
                        </h2>
                        <p className="mt-1 text-sm text-foreground/60">
                            It covers this month: new accounts, breaches, price rises, expiring gift cards and confirmed deletions. We&apos;ll email it too.
                        </p>
                    </section>
                ) : (
                    <>
                        {reports.length > 1 && (
                            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Month">
                                {reports.map((r) => (
                                    <button
                                        key={r.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={r.id === report.id}
                                        onClick={() => setSelected(r.id)}
                                        className={cn(
                                            "rounded-md border px-3 py-1 text-xs transition-colors",
                                            r.id === report.id
                                                ? "border-foreground bg-foreground text-background"
                                                : "border-foreground/15 text-foreground/60 hover:text-foreground",
                                        )}
                                    >
                                        {reportMonth(r.period_start)}
                                    </button>
                                ))}
                            </div>
                        )}
                        <ReportView report={report} />
                    </>
                )}
            </div>
        </main>
    );
}

function ReportView({ report }: { report: GhostReport }) {
    const d = report.data;
    if (isQuietMonth(d)) {
        return (
            <section className="rounded-lg border border-foreground/10 bg-card p-6">
                <h2 className="text-lg font-medium text-foreground">{reportMonth(report.period_start)}: a quiet month</h2>
                <p className="mt-1 text-sm text-foreground/60">No new accounts, breaches, price rises or expiring gift cards. Nothing to do.</p>
            </section>
        );
    }

    const stats = [
        { label: "new accounts", value: d.newAccounts.count },
        { label: "new breaches", value: d.newBreaches.length },
        { label: "price rises", value: d.priceIncreases.length },
        { label: "deletions confirmed", value: d.deletionsConfirmed.length },
    ];

    return (
        <div className="space-y-4">
            <section className="rounded-lg border border-foreground/10 bg-card p-6">
                <h2 className="text-lg font-medium text-foreground">{reportMonth(report.period_start)}</h2>
                <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                    {stats.map((s) => (
                        <div key={s.label}>
                            <div className="font-mono text-2xl tabular-nums text-foreground">{s.value}</div>
                            <div className="text-xs text-foreground/55">{s.label}</div>
                        </div>
                    ))}
                </div>
                {d.foundCents > 0 && (
                    <p className="mt-4 text-sm text-emerald-700 dark:text-emerald-400">
                        {money(d.foundCents)} in gift cards, credits and refunds found.{" "}
                        <Link href="/dashboard/value-recovery" className="underline underline-offset-2">Claim it</Link>
                    </p>
                )}
            </section>

            {d.newBreaches.length > 0 && (
                <Section icon={AlertTriangle} title="New breaches" tone="text-red-600 dark:text-red-400" action={{ href: "/dashboard/accounts?status=breached", label: "See breached accounts" }}>
                    {d.newBreaches.map((b, i) => (
                        <Row key={i} left={b.service} right={b.breach + (b.passwords ? " · passwords exposed" : "")} />
                    ))}
                </Section>
            )}

            {d.priceIncreases.length > 0 && (
                <Section icon={TrendingUp} title="Price rises" tone="text-amber-600 dark:text-amber-400" action={{ href: "/dashboard/subscriptions", label: "Review subscriptions" }}>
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
                <Section icon={Gift} title="Expiring soon" tone="text-emerald-600 dark:text-emerald-400" action={{ href: "/dashboard/value-recovery", label: "Use them" }}>
                    {d.expiringSoon.map((g, i) => (
                        <Row key={i} left={g.service} right={`${g.cents ? money(g.cents) + " · " : ""}expires ${day(g.date)}`} />
                    ))}
                </Section>
            )}

            {d.newAccounts.count > 0 && (
                <Section icon={Ghost} title={`${d.newAccounts.count} new account${d.newAccounts.count === 1 ? "" : "s"}`} action={{ href: "/dashboard/accounts", label: "See accounts" }}>
                    <p className="text-sm text-foreground/75">
                        {d.newAccounts.names.join(", ")}
                        {d.newAccounts.count > d.newAccounts.names.length && ` and ${d.newAccounts.count - d.newAccounts.names.length} more`}
                    </p>
                </Section>
            )}

            {(d.deletionsConfirmed.length > 0 || d.deletionsSent > 0) && (
                <Section icon={Trash2} title="Deletions" action={{ href: "/dashboard/accounts?tab=deletions", label: "See requests" }}>
                    {d.deletionsSent > 0 && (
                        <p className="text-sm text-foreground/75">
                            {d.deletionsSent} deletion request{d.deletionsSent === 1 ? "" : "s"} sent.
                        </p>
                    )}
                    {d.deletionsConfirmed.map((c, i) => (
                        <Row key={i} left={c.service} right={`confirmed deleted ${day(c.date)}`} />
                    ))}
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
        <section className="rounded-lg border border-foreground/10 bg-card p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <Icon className={cn("h-4 w-4", tone ?? "text-foreground/60")} /> {title}
                </h3>
                {action && (
                    <Link href={action.href} className="text-xs text-foreground/60 underline-offset-2 hover:underline">
                        {action.label} →
                    </Link>
                )}
            </div>
            <div className="space-y-1.5">{children}</div>
        </section>
    );
}

function Row({ left, right }: { left: string; right: string }) {
    return (
        <div className="flex justify-between gap-4 text-sm">
            <span className="truncate text-foreground">{left}</span>
            <span className="shrink-0 text-right text-foreground/60">{right}</span>
        </div>
    );
}

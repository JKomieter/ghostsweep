"use client";

import { Lock, ShieldAlert, Send, Clock } from "lucide-react";
import { UpgradeTrigger } from "../upgrade_paywall";
import { PAID_PLANS } from "@/lib/plans";

export type LockedSummary = {
    count: number;
    breached: number;
    unused: number;
    sendable: number;
    topCategories: { category: string; count: number }[];
};

// Fixed widths so the placeholder rows look like real names without being any
const GHOST_ROWS = [
    { name: "w-32", meta: "w-20" },
    { name: "w-24", meta: "w-28" },
    { name: "w-40", meta: "w-16" },
];

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/**
 * Under the free preview: what's still hidden, in the user's own numbers. Counts only, never
 * which accounts, so it teases without giving the list away.
 */
export default function LockedAccountsTeaser({
    locked,
    previewCount,
    totalCount,
}: {
    locked: LockedSummary;
    previewCount: number | null;
    totalCount: number;
}) {
    if (locked.count === 0) return null;

    const stats = [
        locked.breached > 0 && {
            icon: ShieldAlert,
            value: locked.breached,
            label: locked.breached === 1 ? "is in a known data breach" : "are in known data breaches",
            tone: "text-red-600 dark:text-red-400",
        },
        locked.sendable > 0 && {
            icon: Send,
            value: locked.sendable,
            label: "we can send deletion requests for",
            tone: "text-emerald-600 dark:text-emerald-400",
        },
        locked.unused > 0 && {
            icon: Clock,
            value: locked.unused,
            label: "you haven't used in over a year",
            tone: "text-amber-600 dark:text-amber-400",
        },
    ].filter(Boolean) as { icon: typeof Lock; value: number; label: string; tone: string }[];

    return (
        <section aria-label="Hidden accounts" className="relative overflow-hidden rounded-xl border border-foreground/10 bg-card">
            {/* Placeholder rows under a blur: there's more list here */}
            <div aria-hidden className="pointer-events-none select-none blur-[3px] opacity-60">
                {GHOST_ROWS.map((row, i) => (
                    <div key={i} className="flex items-center gap-3 border-b border-foreground/5 px-4 py-3">
                        <div className="h-8 w-8 shrink-0 rounded-full bg-foreground/10" />
                        <div className="space-y-1.5">
                            <div className={`h-3 rounded bg-foreground/15 ${row.name}`} />
                            <div className={`h-2.5 rounded bg-foreground/10 ${row.meta}`} />
                        </div>
                        <div className="ml-auto h-5 w-20 rounded-full bg-foreground/10" />
                    </div>
                ))}
            </div>

            <div className="relative -mt-16 bg-linear-to-b from-transparent via-card to-card px-6 pb-8 pt-16 text-center">
                <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Lock className="h-5 w-5" />
                </div>
                <h3 className="text-xl font-semibold tracking-tight text-foreground">
                    {plural(locked.count, "more account")} {locked.count === 1 ? "is" : "are"} still hidden
                </h3>
                <p className="mx-auto mt-2 max-w-md text-sm text-foreground/60">
                    You&apos;re seeing your {previewCount ?? 10} riskiest. Here&apos;s what the rest of your list holds.
                </p>

                {stats.length > 0 && (
                    <ul className="mx-auto mt-6 grid max-w-2xl gap-3 sm:grid-cols-3">
                        {stats.map(({ icon: Icon, value, label, tone }) => (
                            <li key={label} className="rounded-lg border border-foreground/10 bg-background/60 p-4 text-left">
                                <Icon className={`mb-2 h-4 w-4 ${tone}`} />
                                <p className={`text-2xl font-semibold tabular-nums ${tone}`}>{value.toLocaleString()}</p>
                                <p className="mt-0.5 text-xs leading-snug text-foreground/60">{label}</p>
                            </li>
                        ))}
                    </ul>
                )}

                {locked.topCategories.length > 0 && (
                    <p className="mt-5 text-xs text-foreground/55">
                        Mostly{" "}
                        {locked.topCategories.map((c, i) => (
                            <span key={c.category}>
                                {i > 0 && (i === locked.topCategories.length - 1 ? " and " : ", ")}
                                <span className="font-medium text-foreground/75">{c.category.toLowerCase()}</span> ({c.count})
                            </span>
                        ))}
                    </p>
                )}

                <UpgradeTrigger
                    reason="accounts"
                    className="mt-6 inline-flex items-center justify-center rounded-lg bg-primary px-6 py-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
                >
                    Unlock all {Math.max(totalCount, locked.count).toLocaleString()} accounts
                </UpgradeTrigger>
                <p className="mt-3 text-xs text-foreground/45">Buster is a one-time {PAID_PLANS.buster.price}. Pro is {PAID_PLANS.pro.price}/mo. Your data is never sold or shared.</p>
            </div>
        </section>
    );
}

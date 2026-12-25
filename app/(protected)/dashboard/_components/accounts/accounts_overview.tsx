"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { scoreLevel, type ScoreFactor } from "@/lib/risk-score";
import { breachCountLabel, type BreachCheckStatus } from "@/lib/breaches";

export type OverviewFilter = "all" | "breached" | "unused" | "deleted";

interface AccountsOverviewProps {
    /** null when it couldn't be worked out (breaches didn't load) or there are no accounts to score: shown as "—", never a made-up number */
    privacyScore: number | null;
    factors?: ScoreFactor[] | null;
    totalCount: number;
    /** null when breaches couldn't be loaded */
    breachedCount: number | null;
    breachCheck?: BreachCheckStatus | null;
    unusedCount: number;
    deletedCount: number;
    active: OverviewFilter;
    onSelect: (filter: OverviewFilter) => void;
}

function scoreTone(score: number | null) {
    if (score === null) return { text: "text-foreground/45", stroke: "stroke-foreground/20", word: "Unavailable" };
    const word = scoreLevel(score);
    if (word === "At risk") return { text: "text-red-600 dark:text-red-400", stroke: "stroke-red-500", word };
    if (word === "Fair") return { text: "text-amber-700 dark:text-amber-400", stroke: "stroke-amber-500", word };
    return { text: "text-primary", stroke: "stroke-primary", word };
}

/** Thin ring that fills to the score. */
function ScoreRing({ score }: { score: number | null }) {
    const r = 52;
    const c = 2 * Math.PI * r;
    const filled = score === null ? 0 : Math.max(0, Math.min(100, score)) / 100;
    const tone = scoreTone(score);
    return (
        <div className="relative h-36 w-36 shrink-0">
            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
                <circle cx="60" cy="60" r={r} fill="none" strokeWidth="6" className="stroke-foreground/[0.07]" />
                <circle
                    cx="60"
                    cy="60"
                    r={r}
                    fill="none"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={c}
                    strokeDashoffset={c * (1 - filled)}
                    className={`${tone.stroke} transition-[stroke-dashoffset] duration-700 ease-out`}
                />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={`text-4xl font-semibold tracking-tight tabular-nums ${tone.text}`}>
                    {score === null ? "—" : score}
                </span>
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-foreground/45">of 100</span>
            </div>
        </div>
    );
}

/**
 * Privacy Score and the account counts in one panel. Each count is also the
 * filter for the list below, so there's one control instead of two.
 */
export default function AccountsOverview({
    privacyScore,
    factors,
    totalCount,
    breachedCount,
    breachCheck,
    unusedCount,
    deletedCount,
    active,
    onSelect,
}: AccountsOverviewProps) {
    const [open, setOpen] = useState(false);
    const tone = scoreTone(privacyScore);
    const nothingToScore = privacyScore === null && totalCount + deletedCount === 0;
    // Never show 0 for a check that failed or never ran
    const breached =
        breachedCount === null ? "—" : breachCheck ? breachCountLabel(breachedCount, breachCheck) : breachedCount;

    const stats: { key: OverviewFilter; label: string; value: number | string; hint: string; tone?: string }[] = [
        { key: "all", label: "Accounts", value: totalCount, hint: "Signed up with your email" },
        { key: "breached", label: "Breached", value: breached, hint: breachedCount === null ? "Couldn't check right now" : "Data exposed in a breach", tone: "text-red-600 dark:text-red-400" },
        { key: "unused", label: "Unused", value: unusedCount, hint: "No email in over a year", tone: "text-amber-700 dark:text-amber-400" },
        { key: "deleted", label: "Deleting", value: deletedCount, hint: "Requested or closed", tone: "text-primary" },
    ];

    return (
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="grid gap-0 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                {/* Score */}
                <div className="flex items-center gap-6 p-6 sm:p-8 border-b border-border lg:border-b-0 lg:border-r">
                    <ScoreRing score={privacyScore} />
                    <div className="min-w-0 space-y-2">
                        <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Privacy Score</p>
                        <p className={`text-xl font-semibold tracking-tight ${tone.text}`}>{nothingToScore ? "No score yet" : tone.word}</p>
                        <p className="text-sm leading-relaxed text-foreground/60">
                            {nothingToScore
                                ? "Connect an inbox or add accounts to get your score."
                                : privacyScore === null
                                ? "We couldn't work out your score right now."
                                : "Goes up as you delete accounts you don't use, starting with breached ones."}
                        </p>
                        {factors && factors.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setOpen((o) => !o)}
                                className="inline-flex items-center gap-1 text-sm font-medium text-foreground/70 hover:text-foreground"
                                aria-expanded={open}
                            >
                                How it&apos;s scored
                                <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
                            </button>
                        )}
                    </div>
                </div>

                {/* Counts, which double as filters */}
                {/* gap-px over the border colour draws the hairlines between cells */}
                <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
                    {stats.map((s) => {
                        const selected = active === s.key;
                        return (
                            <button
                                key={s.key}
                                type="button"
                                onClick={() => onSelect(s.key)}
                                aria-pressed={selected}
                                className={[
                                    "group relative flex flex-col items-start justify-between gap-6 p-5 sm:p-6 text-left transition-colors",
                                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                                    selected ? "bg-muted/60" : "bg-card hover:bg-muted/30",
                                ].join(" ")}
                            >
                                {selected && <span className="absolute inset-x-5 sm:inset-x-6 top-0 h-0.5 bg-foreground" aria-hidden />}
                                <span className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">{s.label}</span>
                                <span className="space-y-1">
                                    <span className={`block tabular-nums ${typeof s.value === "number" ? "text-3xl font-semibold tracking-tight" : "text-base font-medium"} ${s.tone && s.value !== 0 ? s.tone : "text-foreground"}`}>
                                        {s.value}
                                    </span>
                                    <span className="block text-xs text-foreground/50">{s.hint}</span>
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {open && factors && (
                <div className="border-t border-border px-6 py-6 sm:px-8">
                    <p className="mb-5 max-w-2xl text-sm text-foreground/60">
                        Every account starts at 100. Each factor takes off points, up to its limit. Your score updates as soon as you delete or fix accounts.
                    </p>
                    <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
                        {factors.map((f) => (
                            <div key={f.key} className="space-y-1">
                                <div className="flex items-baseline justify-between gap-3">
                                    <span className="text-sm font-medium text-foreground">{f.label}</span>
                                    <span className={`font-mono text-sm tabular-nums ${f.lost > 0 ? "text-red-600 dark:text-red-400" : "text-foreground/45"}`}>
                                        −{f.lost}
                                        <span className="text-foreground/35"> / {f.max}</span>
                                    </span>
                                </div>
                                <div className="h-1 overflow-hidden rounded-full bg-foreground/[0.06]">
                                    <div
                                        className={`h-full rounded-full ${f.lost > 0 ? "bg-red-500/70" : "bg-foreground/15"}`}
                                        style={{ width: `${f.max ? Math.round((f.lost / f.max) * 100) : 0}%` }}
                                    />
                                </div>
                                <p className="text-xs leading-relaxed text-foreground/55">{f.detail}</p>
                                {f.lost > 0 && <p className="text-xs leading-relaxed text-foreground/75">To raise it: {f.howToRaise}</p>}
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </section>
    );
}

"use client";

import { useState } from "react";
import type { ScoreFactor } from "@/lib/risk-score";

interface PrivacyScoreCardProps {
    /** null when it couldn't be worked out (breaches didn't load): shown as "—", never a made-up number */
    privacyScore: number | null;
    factors?: ScoreFactor[] | null;
}

export default function PrivacyScoreCard({
    privacyScore,
    factors,
}: PrivacyScoreCardProps) {
    const [open, setOpen] = useState(false);
    const getScoreColor = (score: number) => {
        if (score < 50) return "text-red-600 dark:text-red-400";
        if (score < 75) return "text-amber-700 dark:text-amber-400";
        return "text-emerald-600 dark:text-emerald-400";
    };

    return (
        <div className="rounded-lg border border-foreground/10 bg-card p-6 hover:bg-foreground/[0.03]">
            <div className="space-y-3">
                <span className="text-xs font-medium text-foreground/55">Privacy Score</span>
                <div className={`text-3xl font-mono font-medium tabular-nums ${privacyScore === null ? "text-foreground/50" : getScoreColor(privacyScore)}`}>
                    {privacyScore === null ? "—" : `${privacyScore}/100`}
                </div>
                {privacyScore === null && <p className="text-xs text-foreground/55">Couldn&apos;t work out your score right now.</p>}
                {factors && factors.length > 0 && (
                    <button type="button" onClick={() => setOpen((o) => !o)} className="text-xs text-foreground/60 underline underline-offset-2 hover:text-foreground" aria-expanded={open}>
                        {open ? "Hide" : "How this is scored"}
                    </button>
                )}
            </div>
            {open && factors && (
                <div className="mt-4 space-y-3 border-t border-foreground/10 pt-4 text-xs">
                    <p className="text-foreground/60">
                        Start at 100. Each factor takes off points, up to its limit. It updates as soon as you delete or fix accounts.
                    </p>
                    {factors.map((f) => (
                        <div key={f.key} className="space-y-0.5">
                            <div className="flex items-baseline justify-between gap-2">
                                <span className="font-medium text-foreground">{f.label}</span>
                                <span className={`font-mono tabular-nums ${f.lost > 0 ? "text-red-600 dark:text-red-400" : "text-foreground/50"}`}>
                                    −{f.lost} <span className="text-foreground/40">/ {f.max}</span>
                                </span>
                            </div>
                            <div className="text-foreground/55">{f.detail}</div>
                            {f.lost > 0 && <div className="text-foreground/70">To raise it: {f.howToRaise}</div>}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
"use client";

import { BarChart3, ArrowRight, Lock } from "lucide-react";
import Link from "next/link";

const FEATURES = [
  {
    icon: Lock,
    title: "Centralized identity monitoring",
    body: "Monitor your entire leadership team's digital footprint and exposure levels in one dashboard.",
  },
  {
    icon: BarChart3,
    title: "Executive data wiping",
    body: "Deletion links and privacy contacts for 100+ data brokers, so sensitive executive information can be removed.",
  },
];

export function ExecutiveProtectionTier() {
  return (
    <section className="space-y-10">
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">
          For security and admin teams
        </p>
        <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Executive protection, handled quietly
        </h2>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <ul className="grid gap-px bg-border sm:grid-cols-2">
          {FEATURES.map((f) => (
            <li key={f.title} className="space-y-3 bg-card p-6 sm:p-8">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-primary">
                <f.icon className="h-4 w-4" aria-hidden />
              </span>
              <h3 className="text-[15px] font-semibold text-foreground">{f.title}</h3>
              <p className="text-sm leading-relaxed text-foreground/60">{f.body}</p>
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-4 border-t border-border px-6 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p className="text-sm text-foreground/55">
            Discreet rollout and pricing for leadership and admin teams.
          </p>
          <Link
            href="mailto:support@ghostsweep.com?subject=Inquiry:%20GhostSweep%20Executive%20Admin%20Suite"
            className="group inline-flex shrink-0 items-center justify-center gap-2 rounded-md border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Talk with the founder
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}

"use client";

import { PAID_PLANS } from "@/lib/plans";
import { Check, Minus } from "lucide-react";

const features = [
  {
    name: "Account Discovery",
    description: "Find forgotten accounts across the web",
    manual: false,
    deleteMe: false,
    ghostsweep: true,
    ghostsweepDetail: "10+ Year History",
  },
  {
    name: "Shadow Mapping",
    description: "Visualize exposure and data broker connections",
    manual: false,
    deleteMe: false,
    ghostsweep: true,
    ghostsweepDetail: "Interactive Network Graph",
  },
  {
    name: "Data Broker Opt-Out",
    description: "Deletion templates for 100+ data brokers",
    manual: true,
    manual_detail: "100+ Hours",
    deleteMe: true,
    deleteMe_detail: "Yearly Subscription",
    ghostsweep: true,
    ghostsweepDetail: "Templates & tracking",
  },
  {
    name: "Credential Audit",
    description: "Find password leaks and breached accounts",
    manual: false,
    deleteMe: false,
    ghostsweep: true,
    ghostsweepDetail: "HaveIBeenPwned Integration",
  },
  {
    name: "CCPA Compliance",
    description: "Legal right-to-delete workflow",
    manual: true,
    manual_detail: "DIY",
    deleteMe: true,
    deleteMe_detail: "Basic",
    ghostsweep: true,
    ghostsweepDetail: "Guided workflow",
  },
  {
    name: "Privacy-First",
    description: "Zero-storage scanning, no password access",
    manual: true,
    manual_detail: "Your control",
    deleteMe: false,
    ghostsweep: true,
    ghostsweepDetail: "OAuth 2.0, CASA Certified",
  },
  {
    name: "Cost",
    description: "Annual cost for single user",
    manual: true,
    manual_detail: "$0 (Your time)",
    deleteMe: true,
    deleteMe_detail: "$129-149/year",
    ghostsweep: true,
    ghostsweepDetail: `${PAID_PLANS.sentinel.price}/year (or ${PAID_PLANS.pro.price}/mo)`,
  },
];

const columns = [
  { key: "manual", label: "Manual deletion", short: "Manual" },
  { key: "deleteMe", label: "DeleteMe / Onerep", short: "DeleteMe" },
  { key: "ghostsweep", label: "GhostSweep", short: "GhostSweep" },
] as const;

function cell(feature: (typeof features)[number], key: (typeof columns)[number]["key"]) {
  if (key === "manual") return { has: feature.manual, detail: feature.manual_detail };
  if (key === "deleteMe") return { has: feature.deleteMe, detail: feature.deleteMe_detail };
  return { has: feature.ghostsweep, detail: feature.ghostsweepDetail };
}

function Mark({ has, detail, accent }: { has: boolean; detail?: string; accent?: boolean }) {
  return has ? (
      <div className="flex flex-col items-center gap-1">
        <Check className={`h-4 w-4 ${accent ? "text-primary" : "text-foreground/55"}`} aria-hidden />
        <span className="sr-only">Yes{detail ? ": " : ""}</span>
        {detail && (
          <span className={`text-xs leading-snug ${accent ? "font-medium text-foreground/80" : "text-foreground/50"}`}>
            {detail}
          </span>
        )}
      </div>
    ) : (
      <div className="flex justify-center">
        <Minus className="h-4 w-4 text-foreground/25" aria-hidden />
        <span className="sr-only">No</span>
      </div>
    );
}

export function ComparisonMatrix() {
  return (
    <section className="space-y-10">
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Compare</p>
        <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          How GhostSweep compares
        </h2>
        <p className="mx-auto max-w-xl text-base leading-relaxed text-foreground/60">
          A side-by-side view of manual work, traditional services, and GhostSweep.
        </p>
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)] md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Feature comparison of manual deletion, DeleteMe / Onerep and GhostSweep</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="min-w-[220px] px-6 py-4 text-left text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">
                Feature
              </th>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={`px-4 py-4 text-center text-sm font-semibold ${
                    c.key === "ghostsweep" ? "bg-primary/[0.04] text-primary" : "text-foreground/70"
                  }`}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {features.map((feature) => (
              <tr key={feature.name}>
                <th scope="row" className="px-6 py-4 text-left align-top font-normal">
                  <p className="font-medium text-foreground">{feature.name}</p>
                  <p className="mt-0.5 text-[13px] text-foreground/50">{feature.description}</p>
                </th>
                {columns.map((c) => {
                  const v = cell(feature, c.key);
                  return (
                    <td
                      key={c.key}
                      className={`px-4 py-4 text-center align-middle ${c.key === "ghostsweep" ? "bg-primary/[0.04]" : ""}`}
                    >
                      <Mark has={v.has} detail={v.detail} accent={c.key === "ghostsweep"} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile list */}
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)] md:hidden">
        {features.map((feature) => (
          <li key={feature.name} className="space-y-3 p-4">
            <div>
              <h3 className="text-[15px] font-medium text-foreground">{feature.name}</h3>
              <p className="mt-0.5 text-[13px] text-foreground/50">{feature.description}</p>
            </div>

            <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border bg-border text-center">
              {columns.map((c) => {
                const v = cell(feature, c.key);
                return (
                  <div key={c.key} className={`space-y-1.5 p-2.5 ${c.key === "ghostsweep" ? "bg-primary/[0.04]" : "bg-card"}`}>
                    <dt className={`text-[11px] font-medium uppercase tracking-[0.08em] ${c.key === "ghostsweep" ? "text-primary" : "text-foreground/50"}`}>
                      {c.short}
                    </dt>
                    <dd>
                      <Mark has={v.has} detail={v.detail} accent={c.key === "ghostsweep"} />
                    </dd>
                  </div>
                );
              })}
            </dl>
          </li>
        ))}
      </ul>

      {/* Note */}
      <div className="space-y-1 text-center">
        <p className="text-sm text-foreground/55">
          This is a simplified view. Your inbox and risk profile are unique.
        </p>
        <p className="text-sm text-foreground/45">
          You can try Pro features free for 1 day to see how it feels in practice.
        </p>
      </div>
    </section>
  );
}

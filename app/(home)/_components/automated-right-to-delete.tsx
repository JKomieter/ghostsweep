"use client";

import { PAID_PLANS } from "@/lib/plans";
import { Check, Clock, Minus } from "lucide-react";

type RequestStatus = "queued" | "pending" | "sent";

interface DeletionRequest {
  broker: string;
  status: RequestStatus;
  timestamp?: string;
}

// An illustration of the tracker, not live data: requests are sent by the user from their own inbox
const EXAMPLE_REQUESTS: DeletionRequest[] = [
  { broker: "Acxiom", status: "sent", timestamp: "2 min ago" },
  { broker: "Spokeo", status: "sent", timestamp: "1 min ago" },
  { broker: "Whitepages", status: "pending" },
  { broker: "CoreLogic", status: "pending" },
  { broker: "MyLife", status: "queued" },
  { broker: "People Data Labs", status: "queued" },
];

const TOP_BROKERS = [
  "Acxiom",
  "Spokeo",
  "Whitepages",
  "CoreLogic",
  "MyLife",
  "People Data Labs",
  "Epsilon",
  "Experian",
];

const STATUS: Record<RequestStatus, { label: string; className: string }> = {
  sent: { label: "Sent", className: "bg-primary/[0.08] text-primary ring-primary/20" },
  pending: { label: "In progress", className: "bg-amber-500/10 text-amber-800 ring-amber-500/25 dark:text-amber-400" },
  queued: { label: "Queued", className: "bg-foreground/[0.04] text-foreground/65 ring-foreground/10" },
};

const STEPS = [
  {
    title: "Map your identity",
    body: "We verify your name, email, address, and phone number to create an accurate identity profile for deletion requests.",
  },
  {
    title: "Generate CCPA emails",
    body: "We automatically generate legally compliant CCPA/CPRA \u201cRequest to Delete\u201d emails for 100+ US brokers.",
  },
  {
    title: "Send it yourself",
    body: "Open each drafted email in your inbox and send it yourself. We give you the contact address and deletion link for every service.",
  },
];

const PANEL = "rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const EYEBROW = "text-xs font-medium uppercase tracking-[0.12em] text-foreground/50";

export function AutomatedRightToDelete() {
  const requests = EXAMPLE_REQUESTS;
  const successCount = requests.filter((r) => r.status === "sent").length;
  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const totalCount = requests.length;
  const pct = Math.round((successCount / totalCount) * 100);

  return (
    <section className="space-y-10">
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <p className={EYEBROW}>Right-to-delete workflow</p>
        <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Deletion templates, without the chaos
        </h2>
        <p className="mx-auto max-w-xl text-base leading-relaxed text-foreground/60">
          We prepare CCPA/CPRA-compliant drafts for US data brokers. You review, approve, and send from your own inbox.
        </p>
      </div>

      {/* Example tracker */}
      <section className={`${PANEL} overflow-hidden`} aria-labelledby="rtd-tracker">
        <header className="flex items-center justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <h3 id="rtd-tracker" className="text-[15px] font-semibold text-foreground">
            Request tracker
          </h3>
          <span className="rounded-full bg-foreground/[0.04] px-2.5 py-0.5 text-xs font-medium text-foreground/60 ring-1 ring-inset ring-foreground/10">
            Example
          </span>
        </header>

        <div className="grid grid-cols-3 gap-px border-b border-border bg-border">
          {[
            { label: "Sent", value: successCount, tone: "text-primary" },
            { label: "In progress", value: pendingCount, tone: "text-amber-700 dark:text-amber-400" },
            { label: "Brokers", value: totalCount, tone: "text-foreground" },
          ].map((s) => (
            <div key={s.label} className="space-y-3 bg-card p-4 sm:p-6">
              <p className={EYEBROW}>{s.label}</p>
              <p className={`text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl ${s.tone}`}>{s.value}</p>
            </div>
          ))}
        </div>

        <div className="space-y-2 border-b border-border px-5 py-4 sm:px-6">
          <div className="flex items-center justify-between text-sm">
            <span className="text-foreground/55">Overall completion</span>
            <span className="font-medium tabular-nums text-foreground">{pct}%</span>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-foreground/[0.07]">
            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <ul className="divide-y divide-border">
          {requests.map((request) => {
            const Icon = request.status === "sent" ? Check : request.status === "pending" ? Clock : Minus;
            return (
              <li key={request.broker} className="flex items-center gap-3 px-5 py-3.5 sm:px-6">
                <Icon
                  className={`h-4 w-4 shrink-0 ${request.status === "sent" ? "text-primary" : "text-foreground/35"}`}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-[15px] text-foreground">{request.broker}</span>
                {request.timestamp && (
                  <span className="hidden text-[13px] text-foreground/45 sm:inline">{request.timestamp}</span>
                )}
                <span
                  className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS[request.status].className}`}
                >
                  {STATUS[request.status].label}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* How it works */}
      <ol className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
        {STEPS.map((step, i) => (
          <li key={step.title} className="space-y-2 bg-card p-6">
            <p className="text-sm font-medium tabular-nums text-foreground/40">{String(i + 1).padStart(2, "0")}</p>
            <h3 className="text-[15px] font-semibold text-foreground">{step.title}</h3>
            <p className="text-sm leading-relaxed text-foreground/60">{step.body}</p>
          </li>
        ))}
      </ol>

      {/* Brokers covered */}
      <section className={`${PANEL} p-6 sm:p-8`} aria-labelledby="rtd-brokers">
        <h3 id="rtd-brokers" className="text-[15px] font-semibold text-foreground">
          Examples of brokers covered
        </h3>
        <ul className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2.5 sm:grid-cols-2">
          {TOP_BROKERS.map((broker) => (
            <li key={broker} className="flex items-center gap-2.5 text-sm text-foreground/70">
              <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
              {broker}
            </li>
          ))}
        </ul>
        <p className="mt-5 border-t border-border pt-4 text-sm text-foreground/50">
          Plus additional US data brokers, including LexisNexis, Equifax, TransUnion and others.
        </p>
      </section>

      {/* Cost comparison */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className={`${PANEL} p-6`}>
          <h3 className="text-[15px] font-semibold text-foreground">Manual deletion</h3>
          <ul className="mt-3 space-y-2 text-sm text-foreground/55">
            <li>Many hours of research and emailing</li>
            <li>Each broker has different processes</li>
            <li>No unified tracking or follow-up</li>
            <li>High time cost if done manually</li>
          </ul>
        </div>

        <div className="rounded-xl border border-primary/25 bg-card p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <h3 className="text-[15px] font-semibold text-primary">With GhostSweep</h3>
          <ul className="mt-3 space-y-2 text-sm text-foreground/75">
            <li>Typical setup in a few minutes</li>
            <li>Templates designed to be legally consistent</li>
            <li>Central place to track responses</li>
            <li>
              From {PAID_PLANS.buster.price} one-time, or {PAID_PLANS.pro.price}/month
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}

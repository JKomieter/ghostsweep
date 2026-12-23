"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
    AlertTriangle,
    ArrowRight,
    Check,
    ChevronRight,
    Fingerprint,
    Gift,
    Globe,
    LayoutDashboard,
    ListChecks,
    Lock,
    Mail,
    MailX,
    Map as MapIcon,
    RotateCcw,
    Search,
    Shield,
    Trash2,
    X,
    Zap,
} from "lucide-react";
import ServiceLogo from "@/components/service-logo";
import { Pill, type PillTone } from "@/components/app/surface";
import { DELETION_ROUTE_LABELS, type DeletionRoute } from "@/lib/deletion-route";
import { CHECKOUT_REASSURANCE, FREE_ACCOUNT_PREVIEW, PAID_PLANS, type PaidPlanId } from "@/lib/plans";

// An interactive, sample-data replica of the real dashboard (Overview, Accounts, Value Recovery,
// Newsletters, Identity Shadow). Locked actions open the same upgrade pitch the app shows, with
// plan links that carry through signup straight to checkout (see lib/pending-plan.ts).

const SIGNUP_HREF = "/login?mode=signup";
const PLAN_SIGNUP_HREF: Record<PaidPlanId, string> = {
    buster: "/login?mode=signup&plan=buster",
    pro: "/login?mode=signup&plan=monthly",
    sentinel: "/login?mode=signup&plan=annual",
};

// ─── Sample data ───────────────────────────────────────────────
// The Privacy Score follows the app's scoring (lib/risk-score) for this sample inbox:
// 134 accounts, 12 breached, 3 other unused sensitive ones and 30 other unused ones.
// Breaches take off 30, unused sensitive 5.5, unused 14, footprint 5.9: 100 - 55.4 = 45.
// "Unused" counts every account with no email in a year, breached ones included (8 of the 12).
const TOTALS = {
    accounts: 134,
    breached: 12,
    unused: 41,
    shadow: 37,
    value: 285,
    newsletters: 18,
    subsMonthly: 47.96,
    privacyScore: 45,
};

type Risk = "high" | "medium" | "low";

const ACCOUNTS: { name: string; domain: string; yearsUnused: number; breached: boolean; risk: Risk; route: DeletionRoute }[] = [
    { name: "MyFitnessPal", domain: "myfitnesspal.com", yearsUnused: 6, breached: true, risk: "high", route: "website" },
    { name: "Adobe", domain: "adobe.com", yearsUnused: 4, breached: true, risk: "high", route: "website" },
    { name: "Dropbox", domain: "dropbox.com", yearsUnused: 3, breached: true, risk: "high", route: "website" },
    { name: "Canva", domain: "canva.com", yearsUnused: 2, breached: true, risk: "medium", route: "website" },
    { name: "Evite", domain: "evite.com", yearsUnused: 7, breached: true, risk: "medium", route: "steps" },
    { name: "Groupon", domain: "groupon.com", yearsUnused: 5, breached: false, risk: "medium", route: "website" },
    { name: "Quizlet", domain: "quizlet.com", yearsUnused: 8, breached: false, risk: "low", route: "email_yourself" },
    { name: "Spotify", domain: "spotify.com", yearsUnused: 0, breached: false, risk: "low", route: "website" },
];

const VALUES: { service: string; type: string; amount: number; expires: string | null; urgent?: boolean }[] = [
    { service: "Amazon", type: "Gift card", amount: 100, expires: null },
    { service: "Target", type: "Gift card", amount: 50, expires: null },
    { service: "Sephora", type: "Rewards", amount: 40, expires: "in 3 weeks" },
    { service: "Nike", type: "Coupon", amount: 35, expires: "in 5 days", urgent: true },
    { service: "Starbucks", type: "Gift card", amount: 25, expires: "in 9 days", urgent: true },
    { service: "Best Buy", type: "Rewards", amount: 20, expires: null },
    { service: "Uber Eats", type: "Credit", amount: 15, expires: "in 2 months" },
];

const NEWSLETTERS: { sender: string; perMonth: number; opened: string }[] = [
    { sender: "Old Navy", perMonth: 31, opened: "0%" },
    { sender: "Groupon Deals", perMonth: 28, opened: "0%" },
    { sender: "LinkedIn Digest", perMonth: 22, opened: "2%" },
    { sender: "Wayfair", perMonth: 19, opened: "1%" },
    { sender: "Medium Daily", perMonth: 30, opened: "4%" },
];

const SHADOWS: { site: string; matchedBy: string; risk: Risk; note: string }[] = [
    { site: "Pinterest", matchedBy: "username", risk: "medium", note: "Public profile with photo" },
    { site: "Gravatar", matchedBy: "email", risk: "high", note: "Exposes full name + avatar" },
    { site: "Duolingo", matchedBy: "email", risk: "high", note: "Appeared in 2023 data scrape" },
    { site: "Strava", matchedBy: "username", risk: "medium", note: "Activity map is public" },
    { site: "Venmo", matchedBy: "phone", risk: "low", note: "Transactions set to friends" },
];

const SCAN_LOG = [
    "Connecting to inbox…",
    "Reading sender headers since 2009…",
    "Found accounts on adobe.com, dropbox.com, canva.com…",
    "Cross-checking 134 services against breach databases…",
    "Searching 400+ sites for shadow profiles…",
    "Detecting gift cards, coupons & rewards…",
];

// ─── Tabs (mirror the real app sidebar) ────────────────────────
type TabId = "overview" | "accounts" | "value" | "newsletters" | "shadow";

const TABS: { id: TabId; label: string; short: string; icon: typeof LayoutDashboard }[] = [
    { id: "overview", label: "Overview", short: "Overview", icon: LayoutDashboard },
    { id: "accounts", label: "Accounts", short: "Accounts", icon: MapIcon },
    { id: "value", label: "Value Recovery", short: "Value", icon: Zap },
    { id: "newsletters", label: "Newsletters", short: "Mail", icon: Shield },
    { id: "shadow", label: "Identity Shadow", short: "Shadow", icon: Fingerprint },
];

// What each locked action unlocks, shown in the upgrade sheet
type PaywallReason = "accounts" | "delete" | "value" | "newsletters" | "shadow";

const PAYWALL_COPY: Record<PaywallReason, { title: string; body: string }> = {
    accounts: {
        title: `See all ${TOTALS.accounts} accounts`,
        body: `The free scan previews ${FREE_ACCOUNT_PREVIEW}. Unlock the full list, with breach status and last activity for every one.`,
    },
    delete: {
        title: "See how to delete every account",
        body: "Get the direct deletion link and privacy contact for each service, with step-by-step guides so you can close it yourself.",
    },
    value: {
        title: `Claim the $${TOTALS.value} in your inbox`,
        body: "Reveal every gift card number, PIN and coupon code, with redemption links and expiry alerts so nothing lapses.",
    },
    newsletters: {
        title: `Unsubscribe from all ${TOTALS.newsletters} at once`,
        body: "One click clears every mailing list you never read. Pro keeps watching and catches new ones as they appear.",
    },
    shadow: {
        title: `Clean up ${TOTALS.shadow} shadow profiles`,
        body: "Get removal links and step-by-step guides for each profile, plus a weekly re-scan for new ones.",
    },
};

const AUTOPLAY_ORDER: TabId[] = ["overview", "accounts", "value", "newsletters", "shadow"];
const AUTOPLAY_MS = 6000;

const RISK_TONE: Record<Risk, PillTone> = { high: "danger", medium: "warning", low: "neutral" };

const ROUTE_ICON: Record<DeletionRoute, typeof Globe> = {
    send: Mail,
    website: Globe,
    email_yourself: Mail,
    steps: ListChecks,
};

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
    const mq = window.matchMedia(REDUCED_MOTION_QUERY);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
}

function usePrefersReducedMotion() {
    return useSyncExternalStore(
        subscribeReducedMotion,
        () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
        () => false
    );
}

const EYEBROW = "text-xs font-medium uppercase tracking-[0.12em] text-foreground/50";
const PANEL = "overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]";

// ─── Small pieces ──────────────────────────────────────────────
function ScreenHeader({ title, meta, action }: { title: string; meta: React.ReactNode; action?: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 space-y-1">
                <h3 className="text-xl font-semibold tracking-tight text-foreground">{title}</h3>
                <p className="text-sm text-foreground/55">{meta}</p>
            </div>
            {action && <div className="shrink-0">{action}</div>}
        </div>
    );
}

function Logo({ name, domain }: { name: string; domain: string }) {
    return (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-background">
            <ServiceLogo domain={domain} name={name} fallbackClassName="text-foreground/55 text-xs font-semibold" />
        </div>
    );
}

function RouteChip({ route }: { route: DeletionRoute }) {
    const Icon = ROUTE_ICON[route];
    return (
        <span
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-border bg-background px-1.5 py-0.5 text-[11px] font-medium text-foreground/60"
            title={DELETION_ROUTE_LABELS[route].title}
        >
            <Icon className="h-3 w-3" aria-hidden />
            {DELETION_ROUTE_LABELS[route].short}
        </span>
    );
}

function LockedButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
        >
            <Lock className="h-3.5 w-3.5" aria-hidden />
            {children}
        </button>
    );
}

function scoreTone(score: number) {
    if (score < 50) return { text: "text-red-600 dark:text-red-400", stroke: "stroke-red-500", word: "At risk" };
    if (score < 75) return { text: "text-amber-700 dark:text-amber-400", stroke: "stroke-amber-500", word: "Fair" };
    return { text: "text-primary", stroke: "stroke-primary", word: "Good" };
}

/** Same thin ring as the app's Accounts overview. */
function ScoreRing({ score }: { score: number }) {
    const r = 52;
    const c = 2 * Math.PI * r;
    const tone = scoreTone(score);
    return (
        <div className="relative h-28 w-28 shrink-0 sm:h-32 sm:w-32">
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
                    strokeDashoffset={c * (1 - score / 100)}
                    className={tone.stroke}
                />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={`text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl ${tone.text}`}>{score}</span>
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-foreground/45">of 100</span>
            </div>
        </div>
    );
}

// ─── Screens ───────────────────────────────────────────────────
function OverviewScreen({ go }: { go: (t: TabId) => void }) {
    const tone = scoreTone(TOTALS.privacyScore);
    const stats: { label: string; value: string; hint: string; tab?: TabId; className?: string }[] = [
        { label: "Value found", value: `$${TOTALS.value}`, hint: "Gift cards, credits, rewards", tab: "value" },
        { label: "Subscriptions", value: `$${TOTALS.subsMonthly}`, hint: "Recurring charges a month" },
        { label: "Accounts", value: String(TOTALS.accounts), hint: "Signed up with your email", tab: "accounts" },
        { label: "Privacy Score", value: String(TOTALS.privacyScore), hint: `${tone.word} · out of 100`, tab: "accounts", className: tone.text },
    ];
    const priorities = [
        { icon: AlertTriangle, tone: "text-red-600 dark:text-red-400", text: `${TOTALS.breached} breached accounts are still open`, tab: "accounts" as TabId },
        { icon: Gift, tone: "text-amber-700 dark:text-amber-400", text: "$25 Starbucks gift card expires in 9 days", tab: "value" as TabId },
        { icon: Fingerprint, tone: "text-foreground/45", text: "Gravatar is exposing your full name", tab: "shadow" as TabId },
        { icon: MailX, tone: "text-foreground/45", text: `${TOTALS.newsletters} newsletters you never open`, tab: "newsletters" as TabId },
    ];

    return (
        <div className="space-y-6">
            <ScreenHeader title="Welcome back" meta="Last sweep just now · j•••@gmail.com" />

            <div className={`${PANEL} grid grid-cols-2 gap-px bg-border lg:grid-cols-4`}>
                {stats.map((s) => {
                    const body = (
                        <>
                            <span className={EYEBROW}>{s.label}</span>
                            <span className="space-y-1">
                                <span className={`block text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl ${s.className ?? "text-foreground"}`}>
                                    {s.value}
                                </span>
                                <span className="block text-xs text-foreground/50">{s.hint}</span>
                            </span>
                        </>
                    );
                    const cls = "flex flex-col items-start justify-between gap-5 bg-card p-4 text-left sm:p-5";
                    return s.tab ? (
                        <button
                            key={s.label}
                            type="button"
                            onClick={() => go(s.tab!)}
                            className={`${cls} transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}
                        >
                            {body}
                        </button>
                    ) : (
                        <div key={s.label} className={cls}>
                            {body}
                        </div>
                    );
                })}
            </div>

            <section className={PANEL}>
                <header className="border-b border-border px-5 py-3.5">
                    <h4 className="text-[15px] font-semibold text-foreground">Fix these first</h4>
                </header>
                <ul className="divide-y divide-border">
                    {priorities.map((p) => (
                        <li key={p.text}>
                            <button
                                type="button"
                                onClick={() => go(p.tab)}
                                className="group flex w-full items-center gap-3 px-5 py-3.5 text-left text-sm text-foreground/80 transition-colors hover:bg-foreground/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                            >
                                <p.icon className={`h-4 w-4 shrink-0 ${p.tone}`} aria-hidden />
                                <span className="flex-1">{p.text}</span>
                                <ChevronRight className="h-4 w-4 text-foreground/25 transition-transform group-hover:translate-x-0.5" aria-hidden />
                            </button>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}

type AccountFilter = "all" | "breached" | "unused" | "deleted";

const FILTER_TITLES: Record<AccountFilter, string> = {
    all: "All accounts",
    breached: "Breached accounts",
    unused: "Unused accounts",
    deleted: "Deletions",
};

function lastEmail(years: number) {
    if (years === 0) return "Emailed this week";
    return `Last email ${years} ${years === 1 ? "year" : "years"} ago`;
}

function AccountsScreen({ lock }: { lock: (r: PaywallReason) => void }) {
    const [filter, setFilter] = useState<AccountFilter>("all");
    const tone = scoreTone(TOTALS.privacyScore);

    const totals: Record<AccountFilter, number> = {
        all: TOTALS.accounts,
        breached: TOTALS.breached,
        unused: TOTALS.unused,
        deleted: 0,
    };
    const rows =
        filter === "breached"
            ? ACCOUNTS.filter((a) => a.breached)
            : filter === "unused"
              ? ACCOUNTS.filter((a) => a.yearsUnused >= 1)
              : filter === "deleted"
                ? []
                : ACCOUNTS;
    const visible = rows.slice(0, 5);
    const blurred = rows.slice(5).length ? rows.slice(5) : ACCOUNTS.slice(0, 3);
    const more = totals[filter] - visible.length;

    const stats: { key: AccountFilter; label: string; hint: string; tone?: string }[] = [
        { key: "all", label: "Accounts", hint: "Signed up with your email" },
        { key: "breached", label: "Breached", hint: "Data exposed in a breach", tone: "text-red-600 dark:text-red-400" },
        { key: "unused", label: "Unused", hint: "No email in over a year", tone: "text-amber-700 dark:text-amber-400" },
        { key: "deleted", label: "Deleting", hint: "Requested or closed", tone: "text-primary" },
    ];

    return (
        <div className="space-y-6">
            <ScreenHeader title="Accounts" meta="Every account signed up with j•••@gmail.com" />

            {/* Score and counts, like the app's Accounts overview */}
            <section className={PANEL}>
                <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                    <div className="flex items-center gap-5 border-b border-border p-5 sm:p-6 lg:border-b-0 lg:border-r">
                        <ScoreRing score={TOTALS.privacyScore} />
                        <div className="min-w-0 space-y-1.5">
                            <p className={EYEBROW}>Privacy Score</p>
                            <p className={`text-lg font-semibold tracking-tight ${tone.text}`}>{tone.word}</p>
                            <p className="text-sm leading-relaxed text-foreground/60">
                                Goes up as you delete accounts you don&apos;t use, starting with breached ones.
                            </p>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-px bg-border">
                        {stats.map((s) => {
                            const selected = filter === s.key;
                            const value = totals[s.key];
                            return (
                                <button
                                    key={s.key}
                                    type="button"
                                    onClick={() => setFilter(s.key)}
                                    aria-pressed={selected}
                                    className={`relative flex flex-col items-start justify-between gap-4 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-5 ${
                                        selected ? "bg-muted/60" : "bg-card hover:bg-muted/30"
                                    }`}
                                >
                                    {selected && <span className="absolute inset-x-4 top-0 h-0.5 bg-foreground sm:inset-x-5" aria-hidden />}
                                    <span className={EYEBROW}>{s.label}</span>
                                    <span className="space-y-1">
                                        <span className={`block text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl ${s.tone && value !== 0 ? s.tone : "text-foreground"}`}>
                                            {value}
                                        </span>
                                        <span className="block text-xs text-foreground/50">{s.hint}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </section>

            {/* List */}
            <section className={PANEL}>
                <header className="flex items-baseline gap-2 border-b border-border px-4 py-3 sm:px-5">
                    <h4 className="text-sm font-semibold text-foreground">{FILTER_TITLES[filter]}</h4>
                    <span className="text-sm tabular-nums text-foreground/45">{totals[filter]}</span>
                </header>

                {visible.length === 0 ? (
                    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-foreground/[0.04]">
                            <Search className="h-5 w-5 text-foreground/40" aria-hidden />
                        </div>
                        <p className="text-base font-medium text-foreground">No deletions yet</p>
                        <p className="mt-1 max-w-sm text-sm text-foreground/55">
                            Accounts you delete or request deletion for show up here.
                        </p>
                    </div>
                ) : (
                    <>
                        <ul className="divide-y divide-border">
                            {visible.map((a) => {
                                const unused = a.yearsUnused >= 1;
                                return (
                                    <li key={a.domain} className="flex items-center gap-3 px-4 py-3.5 sm:gap-4 sm:px-5">
                                        <Logo name={a.name} domain={a.domain} />
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                                <span className="truncate text-[15px] font-medium text-foreground">{a.name}</span>
                                                {a.breached && (
                                                    <Pill tone="danger" className="text-[11px]" icon={<AlertTriangle className="h-3 w-3" aria-hidden />}>
                                                        Breached
                                                    </Pill>
                                                )}
                                                {unused && (
                                                    <Pill tone="warning" className="text-[11px]">
                                                        Unused
                                                    </Pill>
                                                )}
                                            </div>
                                            <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] text-foreground/50">
                                                <span className="truncate">{a.domain}</span>
                                                <span aria-hidden className="hidden sm:inline">
                                                    ·
                                                </span>
                                                <span className="hidden sm:inline">{lastEmail(a.yearsUnused)}</span>
                                            </div>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                                            <span className="hidden md:inline-flex">
                                                <RouteChip route={a.route} />
                                            </span>
                                            <Pill tone={RISK_TONE[a.risk]} className="hidden capitalize sm:inline-flex">
                                                {a.risk} risk
                                            </Pill>
                                            <button
                                                type="button"
                                                onClick={() => lock("delete")}
                                                aria-label={`Delete ${a.name} account`}
                                                className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-foreground/55 transition-colors hover:bg-red-500/5 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-red-400"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                                                <span className="hidden sm:inline">Delete</span>
                                            </button>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>

                        {/* Locked tail, like the free plan's preview limit */}
                        <div className="relative border-t border-border">
                            <div aria-hidden className="pointer-events-none select-none blur-[5px]">
                                {blurred.map((a) => (
                                    <div key={`b-${a.domain}`} className="flex items-center gap-4 border-b border-border px-5 py-3.5 last:border-0">
                                        <div className="h-9 w-9 shrink-0 rounded-lg border border-border bg-background" />
                                        <div className="flex-1">
                                            <div className="text-[15px] font-medium text-foreground">{a.name}</div>
                                            <p className="text-[13px] text-foreground/50">{a.domain}</p>
                                        </div>
                                        <Pill tone={RISK_TONE[a.risk]}>{a.risk} risk</Pill>
                                    </div>
                                ))}
                            </div>
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-card/80 px-4 text-center">
                                <p className="text-sm font-medium text-foreground/80">
                                    {more} more {filter === "all" ? "" : `${filter} `}
                                    {more === 1 ? "account" : "accounts"}
                                </p>
                                <LockedButton onClick={() => lock("accounts")}>Unlock all {TOTALS.accounts}</LockedButton>
                            </div>
                        </div>
                    </>
                )}

                <footer className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-5">
                    <p className="text-sm tabular-nums text-foreground/55">
                        {visible.length === 0 ? 0 : `1–${visible.length}`} <span className="text-foreground/40">of</span> {totals[filter]}
                    </p>
                    <p className="text-xs text-foreground/45">Sample data</p>
                </footer>
            </section>
        </div>
    );
}

function ValueScreen({ lock }: { lock: (r: PaywallReason) => void }) {
    return (
        <div className="space-y-6">
            <ScreenHeader
                title="Value Recovery"
                meta={
                    <>
                        <span className="font-medium tabular-nums text-foreground">${TOTALS.value}</span> in gift cards, credits and rewards
                    </>
                }
                action={<LockedButton onClick={() => lock("value")}>Unlock to claim</LockedButton>}
            />

            <ul className={`${PANEL} divide-y divide-border`}>
                {VALUES.slice(0, 6).map((v) => (
                    <li key={v.service}>
                        <button
                            type="button"
                            onClick={() => lock("value")}
                            className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-foreground/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                        >
                            <div className="min-w-0 flex-1">
                                <div className="text-[15px] font-medium text-foreground">{v.service}</div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-foreground/50">
                                    <span>{v.type}</span>
                                    <span aria-hidden>·</span>
                                    <span className="inline-flex items-center gap-1 font-mono text-xs">
                                        <span className="select-none blur-sm" aria-label="Hidden until you upgrade">
                                            XKCD-4471-QPLM
                                        </span>
                                        <Lock className="h-3 w-3 text-foreground/40" aria-hidden />
                                    </span>
                                </div>
                            </div>
                            {v.expires && (
                                <Pill tone={v.urgent ? "danger" : "neutral"} className="hidden sm:inline-flex">
                                    Expires {v.expires}
                                </Pill>
                            )}
                            <span className="w-14 text-right text-lg font-semibold tracking-tight tabular-nums text-foreground">${v.amount}</span>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}

function NewslettersScreen({ lock }: { lock: (r: PaywallReason) => void }) {
    // Single unsubscribes work in the demo, so visitors feel the satisfying part before the upsell
    const [gone, setGone] = useState<string[]>([]);
    const remaining = TOTALS.newsletters - gone.length;
    const emailsSaved = NEWSLETTERS.filter((n) => gone.includes(n.sender)).reduce((s, n) => s + n.perMonth, 0);

    return (
        <div className="space-y-6">
            <ScreenHeader
                title="Newsletters"
                meta={
                    <>
                        {remaining} lists ·{" "}
                        {emailsSaved > 0 ? <span className="text-primary">{emailsSaved} fewer emails a month</span> : "130+ emails a month"}
                    </>
                }
                action={<LockedButton onClick={() => lock("newsletters")}>Unsubscribe from all {remaining}</LockedButton>}
            />
            <ul className={`${PANEL} divide-y divide-border`}>
                {NEWSLETTERS.map((n) => {
                    const done = gone.includes(n.sender);
                    return (
                        <li key={n.sender} className="flex items-center gap-4 px-4 py-3.5 sm:px-5">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
                                <Mail className="h-4 w-4 text-foreground/45" aria-hidden />
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className={`truncate text-[15px] font-medium ${done ? "text-foreground/45 line-through" : "text-foreground"}`}>{n.sender}</div>
                                <p className="text-[13px] tabular-nums text-foreground/50">
                                    {n.perMonth} emails a month · {n.opened} opened
                                </p>
                            </div>
                            {done ? (
                                <Pill tone="success" icon={<Check className="h-3 w-3" aria-hidden />}>
                                    Unsubscribed
                                </Pill>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setGone((g) => [...g, n.sender])}
                                    className="inline-flex h-8 items-center rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground/75 transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    Unsubscribe
                                </button>
                            )}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

function ShadowScreen({ lock }: { lock: (r: PaywallReason) => void }) {
    return (
        <div className="space-y-6">
            <ScreenHeader
                title="Identity Shadow"
                meta={`${TOTALS.shadow} profiles you didn't know were linked to you`}
                action={<LockedButton onClick={() => lock("shadow")}>Remove all {TOTALS.shadow}</LockedButton>}
            />
            <ul className={`${PANEL} divide-y divide-border`}>
                {SHADOWS.slice(0, 4).map((s) => (
                    <li key={s.site} className="flex items-center gap-4 px-4 py-3.5 sm:px-5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
                            <Fingerprint className="h-4 w-4 text-foreground/45" aria-hidden />
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[15px] font-medium text-foreground">{s.site}</span>
                                <Pill tone={RISK_TONE[s.risk]} className="capitalize">
                                    {s.risk} risk
                                </Pill>
                            </div>
                            <p className="mt-0.5 text-[13px] text-foreground/50">
                                {s.note} <span aria-hidden>·</span> Matched by {s.matchedBy}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => lock("shadow")}
                            className="inline-flex h-8 shrink-0 items-center rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground/75 transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            Remove
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}

// ─── Scan intro ────────────────────────────────────────────────
function ScanScreen({ progress, line }: { progress: number; line: number }) {
    return (
        <div className="flex min-h-[420px] flex-col items-center justify-center px-6 py-12 text-center">
            <p className={EYEBROW}>Sweeping</p>
            <p className="mt-2 text-xl font-semibold tracking-tight text-foreground">j•••@gmail.com</p>
            <div
                className="mt-6 h-1 w-full max-w-sm overflow-hidden rounded-full bg-foreground/[0.07]"
                role="progressbar"
                aria-label="Sample scan progress"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
            >
                <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${progress}%` }} />
            </div>
            <ul className="mt-6 w-full max-w-sm space-y-2 text-left text-[13px] text-foreground/55">
                {SCAN_LOG.slice(0, line + 1).map((l, i) => (
                    <li key={l} className="flex items-start gap-2.5">
                        {i < line ? (
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                        ) : (
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary motion-safe:animate-pulse" aria-hidden />
                        )}
                        <span className={i < line ? "" : "text-foreground"}>{l}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

// ─── Upgrade sheet (mirrors the in-app paywall) ────────────────
function UpgradeSheet({ reason, onClose }: { reason: PaywallReason; onClose: () => void }) {
    const copy = PAYWALL_COPY[reason];
    const plans: { id: PaidPlanId; featured?: boolean }[] = [{ id: "buster" }, { id: "pro" }, { id: "sentinel", featured: true }];
    const closeRef = useRef<HTMLButtonElement>(null);
    useEffect(() => closeRef.current?.focus(), []);

    return (
        <div
            className="absolute inset-0 z-20 flex items-end justify-center bg-background/85 p-3 backdrop-blur-[2px] sm:items-center"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-labelledby="demo-upgrade-title"
        >
            <div
                className="relative w-full max-w-lg rounded-xl border border-border bg-card p-5 shadow-[0_8px_30px_rgba(0,0,0,0.12)] sm:p-7"
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    ref={closeRef}
                    type="button"
                    onClick={onClose}
                    aria-label="Back to demo"
                    className="absolute right-3 top-3 rounded-md p-1.5 text-foreground/45 transition-colors hover:bg-foreground/[0.05] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <X className="h-4 w-4" />
                </button>
                <p className={EYEBROW}>Paid feature</p>
                <h4 id="demo-upgrade-title" className="mt-2 pr-6 text-xl font-semibold tracking-tight text-foreground">
                    {copy.title}
                </h4>
                <p className="mt-2 text-sm leading-relaxed text-foreground/60">{copy.body}</p>

                <div className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {plans.map(({ id, featured }) => {
                        const plan = PAID_PLANS[id];
                        return (
                            <Link
                                key={id}
                                href={PLAN_SIGNUP_HREF[id]}
                                className={`relative flex items-center justify-between gap-1 rounded-lg border p-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-col sm:items-start ${
                                    featured ? "border-primary bg-primary/[0.04] hover:bg-primary/[0.07]" : "border-border hover:bg-muted/40"
                                }`}
                            >
                                {featured && (
                                    <span className="absolute -top-2.5 right-2.5 rounded-full bg-primary px-2 py-0.5 text-[10px] font-medium text-primary-foreground">
                                        Best value
                                    </span>
                                )}
                                <span className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/55">{plan.name}</span>
                                <span className="text-lg font-semibold tabular-nums text-foreground">
                                    {plan.price}
                                    {plan.period !== "one-time" && <span className="text-xs font-normal text-foreground/50">{plan.period}</span>}
                                </span>
                            </Link>
                        );
                    })}
                </div>

                <p className="mt-3 text-center text-xs text-foreground/50">{CHECKOUT_REASSURANCE}</p>

                <div className="mt-5 border-t border-border pt-4 text-center">
                    <Link href={SIGNUP_HREF} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
                        Not sure yet? Run a free scan on your own inbox
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </Link>
                </div>
            </div>
        </div>
    );
}

// ─── Main ──────────────────────────────────────────────────────
export default function ProductDemo() {
    const reducedMotion = usePrefersReducedMotion();
    const rootRef = useRef<HTMLDivElement>(null);
    const [phase, setPhase] = useState<"idle" | "scanning" | "ready">("idle");
    const [progress, setProgress] = useState(0);
    const [logLine, setLogLine] = useState(0);
    const [tab, setTab] = useState<TabId>("overview");
    const [autoplay, setAutoplay] = useState(true);
    const [paywall, setPaywall] = useState<PaywallReason | null>(null);
    const [hasInteracted, setHasInteracted] = useState(false);

    // Start the scan animation the first time the demo scrolls into view
    useEffect(() => {
        const el = rootRef.current;
        if (!el || phase !== "idle") return;
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setPhase(reducedMotion ? "ready" : "scanning");
                    observer.disconnect();
                }
            },
            { threshold: 0.35 }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [phase, reducedMotion]);

    // Scan progress → dashboard
    useEffect(() => {
        if (phase !== "scanning") return;
        const total = 4200;
        const start = performance.now();
        let frame = 0;
        const tick = (now: number) => {
            const p = Math.min((now - start) / total, 1);
            setProgress(Math.round(p * 100));
            setLogLine(Math.min(SCAN_LOG.length - 1, Math.floor(p * SCAN_LOG.length)));
            if (p < 1) frame = requestAnimationFrame(tick);
            else setTimeout(() => setPhase("ready"), 350);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [phase]);

    // Guided tour: cycle tabs until the visitor takes over
    useEffect(() => {
        if (phase !== "ready" || !autoplay || paywall || reducedMotion) return;
        const id = setTimeout(() => {
            const next = AUTOPLAY_ORDER[(AUTOPLAY_ORDER.indexOf(tab) + 1) % AUTOPLAY_ORDER.length];
            setTab(next);
        }, AUTOPLAY_MS);
        return () => clearTimeout(id);
    }, [phase, autoplay, tab, paywall, reducedMotion]);

    const takeOver = useCallback(() => {
        setAutoplay(false);
        setHasInteracted(true);
    }, []);

    const go = useCallback(
        (t: TabId) => {
            takeOver();
            setTab(t);
        },
        [takeOver]
    );

    const lock = useCallback(
        (r: PaywallReason) => {
            takeOver();
            setPaywall(r);
        },
        [takeOver]
    );

    const replay = () => {
        setPaywall(null);
        setTab("overview");
        setProgress(0);
        setLogLine(0);
        setAutoplay(true);
        setPhase(reducedMotion ? "ready" : "scanning");
    };

    // Escape closes the upgrade sheet
    useEffect(() => {
        if (!paywall) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPaywall(null);
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [paywall]);

    return (
        <section className="relative scroll-mt-16 pb-24 sm:pb-32" id="demo">
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
                <div className="mx-auto mb-10 max-w-2xl text-center sm:mb-12">
                    <p className={EYEBROW}>Product demo</p>
                    <h2 className="mt-3 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                        Click around. This is what a scan looks like.
                    </h2>
                    <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-foreground/60">
                        A working copy of the GhostSweep dashboard, filled with sample data from a first scan.
                    </p>
                </div>

                <div ref={rootRef} className="relative overflow-hidden rounded-xl border border-border bg-background shadow-[0_1px_2px_rgba(0,0,0,0.03),0_12px_40px_-12px_rgba(0,0,0,0.08)]">
                    {/* Window chrome */}
                    <div className="flex items-center gap-3 border-b border-border bg-card px-4 py-2.5">
                        <div className="flex gap-1.5" aria-hidden>
                            <span className="h-2.5 w-2.5 rounded-full bg-foreground/10" />
                            <span className="h-2.5 w-2.5 rounded-full bg-foreground/10" />
                            <span className="h-2.5 w-2.5 rounded-full bg-foreground/10" />
                        </div>
                        <div className="hidden flex-1 truncate rounded-md bg-foreground/[0.04] px-3 py-1 text-center text-xs text-foreground/45 sm:block">
                            ghostsweep.com/dashboard
                        </div>
                        <Pill className="ml-auto sm:ml-0">Sample data</Pill>
                    </div>

                    {phase !== "ready" ? (
                        <ScanScreen progress={progress} line={logLine} />
                    ) : (
                        <div className="flex flex-col md:flex-row">
                            {/* Sidebar (top tabs on mobile) */}
                            <nav
                                aria-label="Demo sections"
                                className="flex gap-1 overflow-x-auto border-b border-border bg-card p-2 md:w-52 md:shrink-0 md:flex-col md:border-b-0 md:border-r md:p-3"
                            >
                                {TABS.map((t) => {
                                    const active = tab === t.id;
                                    return (
                                        <button
                                            key={t.id}
                                            type="button"
                                            onClick={() => go(t.id)}
                                            aria-current={active ? "page" : undefined}
                                            className={`relative flex shrink-0 items-center gap-2.5 overflow-hidden rounded-md px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                                active ? "bg-foreground/[0.05] font-medium text-foreground" : "text-foreground/60 hover:bg-foreground/[0.03] hover:text-foreground"
                                            }`}
                                        >
                                            <t.icon className={`h-4 w-4 shrink-0 ${active ? "text-primary" : ""}`} aria-hidden />
                                            <span className="md:hidden">{t.short}</span>
                                            <span className="hidden md:inline">{t.label}</span>
                                            {/* Autoplay timer: a hairline that fills while this tab shows */}
                                            {active && autoplay && !reducedMotion && (
                                                <span
                                                    key={`${t.id}-timer`}
                                                    className="absolute bottom-0 left-0 h-px bg-foreground/30"
                                                    style={{ animation: `demo-timer ${AUTOPLAY_MS}ms linear forwards` }}
                                                    aria-hidden
                                                />
                                            )}
                                        </button>
                                    );
                                })}
                                <div className="mt-auto hidden pt-4 md:block">
                                    <button
                                        type="button"
                                        onClick={replay}
                                        className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs text-foreground/50 transition-colors hover:bg-foreground/[0.03] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Replay scan
                                    </button>
                                </div>
                            </nav>

                            {/* Screen */}
                            <div className="min-h-[460px] min-w-0 flex-1 p-4 sm:p-6 lg:p-8" onPointerDown={() => autoplay && takeOver()}>
                                {tab === "overview" && <OverviewScreen go={go} />}
                                {tab === "accounts" && <AccountsScreen lock={lock} />}
                                {tab === "value" && <ValueScreen lock={lock} />}
                                {tab === "newsletters" && <NewslettersScreen lock={lock} />}
                                {tab === "shadow" && <ShadowScreen lock={lock} />}
                            </div>
                        </div>
                    )}

                    {paywall && <UpgradeSheet reason={paywall} onClose={() => setPaywall(null)} />}
                </div>

                <p className="mt-3 text-center text-xs text-foreground/45">
                    {phase === "ready" && !hasInteracted ? "Try clicking anything. " : ""}
                    Sample data, not a real inbox.
                </p>

                {/* Conversion strip under the demo */}
                <div className="mt-8 flex flex-col items-center justify-between gap-4 rounded-xl border border-border bg-card px-5 py-5 text-center shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:flex-row sm:px-6 sm:text-left">
                    <p className="text-sm leading-relaxed text-foreground/60">
                        <span className="font-medium text-foreground">Your inbox has its own numbers.</span> The scan is free and runs in the
                        background while you get on with your day.
                    </p>
                    <Link
                        href={SIGNUP_HREF}
                        className="group inline-flex shrink-0 items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                        Scan my inbox free
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                </div>
            </div>

            <style>{`@keyframes demo-timer { from { width: 0% } to { width: 100% } }`}</style>
        </section>
    );
}

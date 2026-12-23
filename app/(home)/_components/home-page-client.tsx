/* eslint-disable react/no-unescaped-entities */
"use client";

import Link from "next/link";
import Image from "next/image";
import Script from "next/script";
import {
    ArrowRight,
    Check,
    Mail,
    Lock,
    EyeOff,
    ShieldCheck,
    Fingerprint,
    ScanSearch,
    Search,
    Trash2,
    Shield,
    Eye,
    AlertTriangle,
    ChevronDown,
    Inbox,
    MailX,
    DollarSign,
    Linkedin,
    Loader2,
} from "lucide-react";
import { useState, useEffect, type FormEvent } from "react";
import { GmailLogo, OutLookLogo } from "@/svgs";
import TeaserScan from "./teaser-scan";
import ProductDemo from "./product-demo";
import SiteFooter from "./site-footer";
import Testimonials from "@/components/testimonials";
import { TESTIMONIALS } from "@/lib/testimonials";
import { ANNUAL_MONTHLY_EQUIVALENT, ANNUAL_SAVINGS_PERCENT, BUSTER_REFUND_NOTE, CHECKOUT_REASSURANCE, FREE_PLAN, PAID_PLANS } from "@/lib/plans";
import { trackFunnel } from "@/lib/analytics";
import { Pill } from "@/components/app/surface";

const SIGNUP_HREF = "/login?mode=signup";

// ─── Structured Data ───────────────────────────────────────────
const structuredData = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "GhostSweep | Know Your Digital Shadow",
    description:
        "GhostSweep discovers every account tied to your inbox, finds shadow profiles across the web, recovers hidden value from gift cards and coupons, monitors data breaches, and helps you delete the accounts you don't need — all from one dashboard.",
    url: "https://www.ghostsweep.com",
    image: "https://znlaksqttxokoeavwqjf.supabase.co/storage/v1/object/public/news/ghost-svgrepo-com.png",
    applicationCategory: "SecurityApplication",
    operatingSystem: "Web",
    publisher: {
        "@type": "Organization",
        name: "GhostSweep",
        logo: {
            "@type": "ImageObject",
            url: "https://znlaksqttxokoeavwqjf.supabase.co/storage/v1/object/public/news/ghost-svgrepo-com.png",
        },
    },
};

const FAQS = [
    {
        q: "What does GhostSweep actually do?",
        a: "GhostSweep connects to your Gmail or Outlook inbox to discover every account you've ever signed up for. You can also import your password manager's export to add accounts your inbox doesn't show, and scan the web for shadow profiles tied to your email, phone, or username. Once discovered, it helps you delete unused accounts, recover forgotten gift cards and coupons, monitor data breaches, and unsubscribe from newsletters — all from one dashboard.",
    },
    {
        q: "Is GhostSweep safe to use with my email?",
        a: "Yes. GhostSweep is CASA Tier 2 verified by Google. We use transient, RAM-only processing — your raw email data is never stored, never sold, never shared. You can revoke access at any time from GhostSweep or your Google/Microsoft account.",
    },
    {
        q: "Is it really free to start?",
        a: "Yes. The breach check and shadow scan on this page need no account. The free plan includes one inbox scan per month, your breach summary, and a preview of your ghost accounts — no credit card required. You only pay if you want the full list and deletion tools.",
    },
    {
        q: "What about accounts that aren't in my inbox?",
        a: "Import them from your password manager. GhostSweep reads exports from Bitwarden, Vaultwarden, 1Password, LastPass, Chrome, Edge, Firefox and Safari. The file is read in your browser: only each login's website and, if the username is an email address, that address are sent to us. Passwords and notes never leave your device. Imported accounts appear alongside the ones from your inbox, with the same deletion tools.",
    },
    {
        q: "What is a shadow profile?",
        a: "A shadow profile is an account that exists on a website or service under your email, phone number, or username — often without your knowledge. These can be old sign-ups, data-harvested entries, or accounts you forgot about years ago. GhostSweep's Identity Shadow scanner finds them across hundreds of services.",
    },
    {
        q: "Can GhostSweep help me delete old accounts?",
        a: "Yes. Every account shows how it gets deleted. When a company only accepts deletion requests by email, GhostSweep sends the request from your own Gmail or Outlook once you've checked and approved it. We track their reply, help you follow up if they go quiet, and you tell us when it's done. Free accounts get 3 requests a month, a Buster Pass includes 10, and Pro is unlimited, with automatic follow-ups. When deletion happens on the company's website, you get the direct page and step-by-step instructions. You can track every deletion from your dashboard.",
    },
    {
        q: "How does GhostSweep find hidden value in my inbox?",
        a: "We look for emails about gift cards, rewards points, coupons, and subscriptions, and read those emails in memory to pull out the details: the code, the balance, the amount and when it renews. We keep only those details, never the full email. Subscriptions are worked out from receipts and renewal notices, so one you've cancelled can still show until we see it end; you can mark any item as not recoverable.",
    },
    {
        q: "Do you sell my data?",
        a: "Never. We have a strict zero-data-selling policy. GhostSweep exists to protect your privacy, not exploit it. We don't sell your personal data, browsing habits, or purchase history to anyone.",
    },
];

const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
};

// ─── Layout primitives ─────────────────────────────────────────
// One rhythm for every section: same width, same vertical space, a hairline between sections.
const container = (width = "max-w-6xl") => `mx-auto w-full ${width} px-5 sm:px-8`;
const CONTAINER = container();
const SECTION = "border-t border-border py-20 sm:py-28 lg:py-32";
const EYEBROW = "text-xs font-medium uppercase tracking-[0.12em] text-foreground/50";
const PANEL = "rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const TEXT_LINK =
    "inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-sm";

// ─── Counter ───────────────────────────────────────────────────
// Static on purpose: numbers that tick up read as marketing, not evidence.
function CountUp({ value, prefix = "", suffix = "" }: { value: number; prefix?: string; suffix?: string }) {
    return (
        <span className="tabular-nums">
            {prefix}
            {value.toLocaleString()}
            {suffix}
        </span>
    );
}

// ─── Social proof ──────────────────────────────────────────────
type PublicStats = { scansCompleted: number; giftCardValue: number };

// Live totals from /api/marketing/stats. Renders nothing until real numbers arrive,
// so a slow or failed request never leaves an empty placeholder under the hero.
function SocialProofStats() {
    const [stats, setStats] = useState<PublicStats | null>(null);

    useEffect(() => {
        let cancelled = false;
        fetch("/api/marketing/stats")
            .then((res) => (res.ok ? res.json() : null))
            .then((data: PublicStats | null) => {
                if (!cancelled && data && data.scansCompleted > 0) setStats(data);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, []);

    if (!stats) return null;

    return (
        <p className="mt-8 text-sm text-foreground/55">
            <span className="font-semibold text-foreground">
                <CountUp value={stats.scansCompleted} />
            </span>{" "}
            scans run
            {stats.giftCardValue > 0 && (
                <>
                    <span className="mx-2 text-foreground/25" aria-hidden>
                        /
                    </span>
                    <span className="font-semibold text-foreground">
                        <CountUp value={stats.giftCardValue} prefix="$" />
                    </span>{" "}
                    in gift cards found
                </>
            )}
        </p>
    );
}

// Testimonials live in lib/testimonials.ts. The section stays hidden while that list is empty.
// A single quote sits in a narrower column; more than one widens to fit the grid.
function TestimonialsSection() {
    if (TESTIMONIALS.length === 0) return null;

    return (
        <section className={SECTION} id="testimonials">
            <div className={container(TESTIMONIALS.length === 1 ? "max-w-3xl" : "max-w-6xl")}>
                <SectionHeading eyebrow="Testimonials" title="What users say" />
                <Testimonials testimonials={TESTIMONIALS} className="max-w-none" />
            </div>
        </section>
    );
}

// ─── Shared bits ───────────────────────────────────────────────
function SectionHeading({
    eyebrow,
    title,
    muted,
    description,
    align = "left",
}: {
    eyebrow: string;
    title: React.ReactNode;
    muted?: React.ReactNode;
    description?: React.ReactNode;
    align?: "left" | "center";
}) {
    const centered = align === "center";
    return (
        <div className={`mb-12 max-w-3xl sm:mb-16 ${centered ? "mx-auto text-center" : ""}`}>
            <p className={`${EYEBROW} mb-4`}>{eyebrow}</p>
            <h2 className="text-3xl font-semibold leading-[1.1] tracking-tight text-foreground sm:text-5xl">
                {title}
                {muted && (
                    <>
                        <br className="hidden sm:block" />{" "}
                        <span className="text-foreground/40">{muted}</span>
                    </>
                )}
            </h2>
            {description && (
                <p
                    className={`mt-5 max-w-xl text-base leading-relaxed text-foreground/60 sm:text-lg ${centered ? "mx-auto" : ""}`}
                >
                    {description}
                </p>
            )}
        </div>
    );
}

function PrimaryCTA({
    href = SIGNUP_HREF,
    children,
    size = "md",
    placement,
}: {
    href?: string;
    children: React.ReactNode;
    size?: "md" | "lg";
    placement: string;
}) {
    const sizing = size === "lg" ? "h-12 px-8 text-base" : "h-11 px-6 text-sm";
    return (
        <Link
            href={href}
            onClick={() => trackFunnel({ name: "homepage_cta_clicked", props: { placement } })}
            className={`group inline-flex items-center justify-center gap-2 rounded-md bg-primary font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background ${sizing}`}
        >
            {children}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
    );
}

/** Quiet "Verified" line used wherever CASA is mentioned. */
function CasaBadge() {
    return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
            <ShieldCheck className="h-3.5 w-3.5" />
            CASA Tier 2 verified
        </span>
    );
}

// Every line here must stay true and match the FAQ / security page.
const ACCESS_FACTS = [
    { label: "Inbox access", value: "Gmail or Outlook, revoke anytime" },
    { label: "Email content", value: "Processed in memory, full emails never kept" },
    { label: "Your data", value: "Never sold, never shared" },
    { label: "Revoking", value: "Anytime, from GhostSweep or your Google / Microsoft account" },
    { label: "To start", value: "Free, no credit card" },
];

function AccessPanel() {
    return (
        <aside aria-label="What GhostSweep can access" className={`${PANEL} overflow-hidden text-left`}>
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
                <h3 className="text-[15px] font-semibold text-foreground">What GhostSweep can access</h3>
                <CasaBadge />
            </div>
            <dl className="divide-y divide-border">
                {ACCESS_FACTS.map((f) => (
                    <div
                        key={f.label}
                        className="grid grid-cols-1 gap-1 px-5 py-4 text-sm sm:grid-cols-[8rem_1fr] sm:gap-4 sm:px-6"
                    >
                        <dt className="text-foreground/50">{f.label}</dt>
                        <dd className="text-foreground">{f.value}</dd>
                    </div>
                ))}
            </dl>
            <div className="border-t border-border px-5 py-4 sm:px-6">
                <Link href="/security" className={TEXT_LINK}>
                    Read how we handle your data
                    <ArrowRight className="h-3.5 w-3.5" />
                </Link>
            </div>
        </aside>
    );
}

// ─── Hero: real breach check ───────────────────────────────────
// The breach check leads because it's the smallest ask: type an email, get a personal
// result in seconds. Connecting an inbox is the bigger ask, so it follows the result.
type Breach = {
    Name: string | null;
    Title: string | null;
    BreachDate: string | null;
    DataClasses: string[] | null;
};

type HeroStatus = "idle" | "loading" | "result" | "error";

// Illustrative numbers, matching the interactive demo below. Labelled as a sample on the card.
const SAMPLE_HEADLINE = { label: "Accounts tied to the inbox", value: "134" };
const SAMPLE_RESULTS: { label: string; value: string; tone?: "red" | "amber" }[] = [
    { label: "Accounts in known breaches", value: "12", tone: "red" },
    { label: "Shadow profiles on other sites", value: "37" },
    { label: "Gift cards, credits & rewards", value: "$285", tone: "amber" },
    { label: "Newsletters never opened", value: "18" },
];

function SampleResultsCard() {
    return (
        <aside
            aria-label="Sample scan results"
            className="overflow-hidden rounded-xl border border-border bg-card text-left shadow-[0_1px_2px_rgba(0,0,0,0.03),0_24px_48px_-24px_rgba(0,0,0,0.12)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.2)]"
        >
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
                <h2 className="text-[15px] font-semibold text-foreground">What a scan finds</h2>
                <Pill>Sample results</Pill>
            </div>

            <div className="px-5 pb-6 pt-7 sm:px-6">
                <p className={EYEBROW}>{SAMPLE_HEADLINE.label}</p>
                <p className="mt-2 text-6xl font-semibold tracking-tight tabular-nums text-foreground sm:text-7xl">
                    {SAMPLE_HEADLINE.value}
                </p>
            </div>

            <dl className="divide-y divide-border border-t border-border">
                {SAMPLE_RESULTS.map((r) => (
                    <div key={r.label} className="flex items-baseline justify-between gap-4 px-5 py-3.5 text-sm sm:px-6">
                        <dt className="text-foreground/60">{r.label}</dt>
                        <dd
                            className={`text-lg font-semibold tabular-nums tracking-tight ${
                                r.tone === "red"
                                    ? "text-red-600 dark:text-red-400"
                                    : r.tone === "amber"
                                      ? "text-amber-700 dark:text-amber-400"
                                      : "text-foreground"
                            }`}
                        >
                            {r.value}
                        </dd>
                    </div>
                ))}
            </dl>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-foreground/[0.015] px-5 py-3.5 sm:px-6">
                <CasaBadge />
                <a href="#demo" className={TEXT_LINK}>
                    Try the interactive demo
                    <ArrowRight className="h-3.5 w-3.5" />
                </a>
            </div>
        </aside>
    );
}

function Hero() {
    const [email, setEmail] = useState("");
    const [status, setStatus] = useState<HeroStatus>("idle");
    const [checkedEmail, setCheckedEmail] = useState("");
    const [breaches, setBreaches] = useState<Breach[]>([]);
    const [errorMsg, setErrorMsg] = useState("");

    const handleCheck = async (e: FormEvent) => {
        e.preventDefault();
        const value = email.trim();
        if (!value) return;

        setCheckedEmail(value);
        setStatus("loading");
        setErrorMsg("");

        try {
            const res = await fetch("/api/breach_check", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ query: value }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                throw new Error(
                    res.status === 429
                        ? "You've hit the free check limit for now. Create a free account to keep going."
                        : data?.error || "We couldn't run the check right now."
                );
            }
            const found = (data?.breaches ?? []) as Breach[];
            setBreaches(found);
            setStatus("result");
            trackFunnel({ name: "hero_breach_check_completed", props: { breaches_found: found.length } });
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : "Something went wrong.");
            setStatus("error");
        }
    };

    const reset = () => {
        setStatus("idle");
        setBreaches([]);
        setEmail("");
    };

    const signupWithEmail = `/login?email=${encodeURIComponent(checkedEmail)}`;
    const leakedData = Array.from(
        new Set(breaches.flatMap((b) => b.DataClasses ?? []))
    ).slice(0, 5);

    return (
        <section className="pb-20 pt-10 sm:pb-28 sm:pt-20 lg:pt-28">
            <div className={`${CONTAINER} grid items-center gap-14 lg:grid-cols-[1.1fr_1fr] lg:gap-20`}>
                <div>
                    <p className={`${EYEBROW} mb-5 sm:mb-7`}>Free breach check · No sign-up</p>

                    <h1 className="text-[2.6rem] font-semibold leading-[1.02] tracking-[-0.025em] text-foreground sm:text-6xl lg:text-7xl">
                        Find every account{" "}
                        <span className="text-foreground/40">you forgot you made.</span>
                    </h1>

                    <p className="mt-5 max-w-xl text-base leading-relaxed text-foreground/60 sm:mt-7 sm:text-lg">
                        <span className="hidden sm:inline">Every old account is one more place your data can leak. </span>
                        See which breaches your email is in, then let GhostSweep find, and help you
                        delete, every account tied to your inbox.
                    </p>

                    <div className="mt-7 w-full max-w-lg sm:mt-10" aria-live="polite">
                        {(status === "idle" || status === "loading") && (
                            <>
                                <form onSubmit={handleCheck}>
                                    <label htmlFor="hero-email" className="sr-only">
                                        Email address
                                    </label>
                                    <div className="flex flex-col items-stretch gap-2 rounded-lg border border-border bg-card p-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition focus-within:border-primary/50 focus-within:ring-4 focus-within:ring-primary/10 sm:flex-row">
                                        <div className="flex flex-1 items-center gap-2.5 px-3">
                                            <Mail className="h-4 w-4 shrink-0 text-foreground/35" aria-hidden />
                                            <input
                                                id="hero-email"
                                                type="email"
                                                required
                                                placeholder="you@email.com"
                                                value={email}
                                                onChange={(e) => setEmail(e.target.value)}
                                                className="h-11 min-w-0 flex-1 bg-transparent text-base text-foreground placeholder-foreground/35 focus:outline-none"
                                                autoComplete="email"
                                                spellCheck={false}
                                                disabled={status === "loading"}
                                            />
                                        </div>
                                        <button
                                            type="submit"
                                            disabled={!email.trim() || status === "loading"}
                                            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-6 text-base font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:opacity-60"
                                        >
                                            {status === "loading" ? (
                                                <>
                                                    <Loader2 className="h-4 w-4 animate-spin" />
                                                    Checking…
                                                </>
                                            ) : (
                                                <>
                                                    Check my email
                                                    <ArrowRight className="h-4 w-4" />
                                                </>
                                            )}
                                        </button>
                                    </div>
                                </form>
                                <p className="mt-3 text-xs text-foreground/50">
                                    Free · No sign-up · We don&apos;t store what you type
                                </p>

                                <Link
                                    href={SIGNUP_HREF}
                                    onClick={() => trackFunnel({ name: "homepage_cta_clicked", props: { placement: "hero_connect_inbox" } })}
                                    className="group mt-8 inline-flex items-center gap-2.5 rounded-sm text-sm font-medium text-foreground/75 transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                                >
                                    <span className="flex items-center gap-1" aria-hidden>
                                        <GmailLogo className="h-4 w-4" />
                                        <OutLookLogo className="h-4 w-4" />
                                    </span>
                                    Or connect your inbox for the full scan (free)
                                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                                </Link>
                            </>
                        )}

                        {status === "result" && (
                            <div
                                className={`${PANEL} overflow-hidden text-left ${
                                    breaches.length > 0 ? "border-red-500/25" : "border-primary/25"
                                }`}
                            >
                                <div className="p-5 sm:p-6">
                                    {breaches.length > 0 ? (
                                        <>
                                            <div className="mb-3 flex items-center gap-2.5">
                                                <AlertTriangle className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                                                <h2 className="text-base font-semibold text-foreground">
                                                    Found in {breaches.length} data breach{breaches.length !== 1 ? "es" : ""}
                                                </h2>
                                            </div>
                                            <p className="mb-3 text-sm leading-relaxed text-foreground/65">
                                                <span className="font-medium text-foreground">{checkedEmail}</span> was
                                                exposed in {breaches.slice(0, 3).map((b) => b.Title ?? b.Name).join(", ")}
                                                {breaches.length > 3 ? ` and ${breaches.length - 3} more` : ""}.
                                                {leakedData.length > 0 && (
                                                    <> Leaked data includes {leakedData.join(", ").toLowerCase()}.</>
                                                )}
                                            </p>
                                            <p className="text-sm leading-relaxed text-foreground/65">
                                                Breaches only show what leaked. Your inbox shows every account still
                                                holding your data, and which ones to delete first.
                                            </p>
                                        </>
                                    ) : (
                                        <>
                                            <div className="mb-3 flex items-center gap-2.5">
                                                <ShieldCheck className="h-5 w-5 shrink-0 text-primary" />
                                                <h2 className="text-base font-semibold text-foreground">No known breaches</h2>
                                            </div>
                                            <p className="text-sm leading-relaxed text-foreground/65">
                                                <span className="font-medium text-foreground">{checkedEmail}</span> isn't
                                                in any public breach we know of. But breaches are only part of the picture:
                                                old accounts you forgot about still hold your data. Your inbox knows where they are.
                                            </p>
                                        </>
                                    )}
                                </div>
                                <div className="border-t border-border bg-foreground/[0.015] p-5 sm:p-6">
                                    <Link
                                        href={signupWithEmail}
                                        onClick={() => trackFunnel({ name: "homepage_cta_clicked", props: { placement: "hero_breach_result" } })}
                                        className="flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                                    >
                                        <GmailLogo className="h-4 w-4 shrink-0" aria-hidden />
                                        Find every account linked to this email
                                        <ArrowRight className="h-4 w-4 shrink-0" />
                                    </Link>
                                    <p className="mt-2.5 text-center text-xs text-foreground/50">
                                        Free · Never changes your inbox · Revoke anytime
                                    </p>
                                    <button
                                        type="button"
                                        onClick={reset}
                                        className="mt-3 w-full rounded-sm text-xs text-foreground/55 transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                                    >
                                        Check a different email
                                    </button>
                                </div>
                            </div>
                        )}

                        {status === "error" && (
                            <div className={`${PANEL} p-5 text-left sm:p-6`}>
                                <p className="mb-4 text-sm text-foreground/75">{errorMsg}</p>
                                <div className="flex flex-col gap-2 sm:flex-row">
                                    <Link
                                        href={signupWithEmail}
                                        onClick={() => trackFunnel({ name: "homepage_cta_clicked", props: { placement: "hero_breach_error" } })}
                                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-primary py-2.5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
                                    >
                                        Connect inbox (free)
                                        <ArrowRight className="h-4 w-4" />
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={reset}
                                        className="flex-1 rounded-md border border-border py-2.5 text-sm text-foreground/70 transition hover:bg-foreground/[0.04]"
                                    >
                                        Try again
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="mt-8 flex flex-col gap-3 border-t border-border pt-6 text-sm text-foreground/55 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
                        <span className="inline-flex items-center gap-2">
                            <ShieldCheck className="h-4 w-4 shrink-0 text-foreground/40" aria-hidden />
                            Never changes your inbox · Full emails never kept · Never sold
                        </span>
                        <a
                            href="#shadow-scan"
                            className="inline-flex items-center gap-2 rounded-sm transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        >
                            <Fingerprint className="h-4 w-4 shrink-0 text-foreground/40" aria-hidden />
                            Scan a username instead
                        </a>
                    </div>

                    <SocialProofStats />
                </div>

                <SampleResultsCard />
            </div>
        </section>
    );
}

// ─── What GhostSweep Does ──────────────────────────────────────
function WhatWeDoSection() {
    const capabilities = [
        {
            icon: Inbox,
            title: "Find every account",
            description:
                "Connect Gmail or Outlook and we surface every service you've ever signed up for, going back years. Import your password manager to add the ones your inbox missed.",
        },
        {
            icon: Fingerprint,
            title: "Uncover shadow profiles",
            description:
                "We search hundreds of sites for accounts tied to your email, phone, or username, even ones you never created.",
        },
        {
            icon: AlertTriangle,
            title: "See what's been breached",
            description:
                "Every account is checked against known data breaches, with alerts when your details show up in new leaks.",
        },
        {
            icon: Trash2,
            title: "Delete what you don't need",
            description:
                "Every account tells you how it's deleted. When a company only takes requests by email, we send it from your Gmail or Outlook once you approve it, track the reply and help you follow up. When it's done on their site, you get the exact page and steps.",
        },
        {
            icon: MailX,
            title: "Silence newsletter noise",
            description:
                "Every mailing list you're on, in one place. Unsubscribe from the ones you don't read in a click.",
        },
        {
            icon: DollarSign,
            title: "Recover forgotten money",
            description:
                "Gift cards, rewards points, expiring coupons, and subscriptions you're still paying for, found in your inbox.",
        },
    ];

    return (
        <section className={SECTION}>
            <div className={CONTAINER}>
                <SectionHeading
                    eyebrow="What you get"
                    title="One scan."
                    muted="Your whole digital footprint."
                    description="Everything you need to understand, clean up, and protect your online identity, in one dashboard."
                />

                <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-border bg-border shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:grid-cols-2 lg:grid-cols-3">
                    {capabilities.map((cap) => (
                        <li key={cap.title} className="bg-card p-6 sm:p-8">
                            <cap.icon className="mb-6 h-5 w-5 text-primary" aria-hidden />
                            <h3 className="mb-2 text-base font-semibold tracking-tight text-foreground">{cap.title}</h3>
                            <p className="text-sm leading-relaxed text-foreground/60">{cap.description}</p>
                        </li>
                    ))}
                </ul>

                <div className="mt-12 flex justify-center">
                    <PrimaryCTA placement="what_we_do">Start my free scan</PrimaryCTA>
                </div>
            </div>
        </section>
    );
}

// ─── How It Works ──────────────────────────────────────────────
function HowItWorksSection() {
    const steps = [
        {
            num: "01",
            title: "Connect your inbox",
            description: "Sign in with Gmail or Outlook through their official permission screen. We never move or delete your email, and you can revoke access anytime.",
            icon: Mail,
        },
        {
            num: "02",
            title: "We scan everywhere",
            description: "Your inbox, the open web, and breach databases, in the background, so you can close the tab.",
            icon: ScanSearch,
        },
        {
            num: "03",
            title: "See the full picture",
            description: "Accounts, shadow profiles, breaches, gift cards, and newsletters, risk-scored on one dashboard.",
            icon: Eye,
        },
        {
            num: "04",
            title: "Clean it up",
            description: "Delete, unsubscribe, and recover value. Nothing happens without your approval.",
            icon: Trash2,
        },
    ];

    return (
        <section className={SECTION}>
            <div className={CONTAINER}>
                <SectionHeading eyebrow="How it works" title="Connect. Discover." muted="Take control." />

                <ol className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
                    {steps.map((step) => (
                        <li key={step.num} className="border-t border-foreground/80 pt-5 dark:border-foreground/60">
                            <div className="mb-6 flex items-center justify-between">
                                <span className="text-sm font-semibold tabular-nums text-foreground">{step.num}</span>
                                <step.icon className="h-4 w-4 text-foreground/35" aria-hidden />
                            </div>
                            <h3 className="mb-2 text-lg font-semibold tracking-tight text-foreground">{step.title}</h3>
                            <p className="text-sm leading-relaxed text-foreground/60">{step.description}</p>
                        </li>
                    ))}
                </ol>

                <p className="mt-12">
                    <Link href="/how-it-works" className={TEXT_LINK}>
                        See the full walkthrough
                        <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                </p>
            </div>
        </section>
    );
}

// ─── Identity Shadow (live teaser scan) ────────────────────────
function IdentityShadowSection() {
    return (
        <section className={`${SECTION} scroll-mt-16 bg-foreground/[0.015]`} id="shadow-scan">
            <div className={CONTAINER}>
                <SectionHeading
                    align="center"
                    eyebrow="Try it now · No account needed"
                    title="Your inbox shows what you signed up for."
                    muted="We find what you didn't."
                    description="Type a username you use online. We'll search hundreds of sites for profiles tied to it, live, right here."
                />

                <div className="mx-auto mb-16 max-w-2xl sm:mb-20">
                    <TeaserScan />
                </div>

                <ul className="grid grid-cols-1 gap-8 border-t border-border pt-10 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                        { icon: Search, title: "Web-wide discovery", description: "Hundreds of services searched by email, phone, or username." },
                        { icon: AlertTriangle, title: "Breach cross-check", description: "See which ghost accounts have already been compromised." },
                        { icon: Shield, title: "Risk scoring", description: "Know which profiles to deal with first." },
                        { icon: Trash2, title: "Full remediation", description: "Visit, delete, ignore, or remove from your map." },
                    ].map((feature) => (
                        <li key={feature.title}>
                            <feature.icon className="mb-4 h-5 w-5 text-primary" aria-hidden />
                            <h3 className="mb-1.5 text-sm font-semibold text-foreground">{feature.title}</h3>
                            <p className="text-sm leading-relaxed text-foreground/60">{feature.description}</p>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}

// ─── Privacy Section ───────────────────────────────────────────
function PrivacySection() {
    return (
        <section className={SECTION}>
            <div className={`${CONTAINER} grid items-start gap-14 lg:grid-cols-2 lg:gap-20`}>
                <div>
                    <p className={`${EYEBROW} mb-4`}>Privacy</p>
                    <h2 className="text-3xl font-semibold leading-[1.1] tracking-tight text-foreground sm:text-5xl">
                        We see your shadow.
                        <br />
                        <span className="text-foreground/40">Never your secrets.</span>
                    </h2>
                    <p className="mt-5 max-w-lg text-base leading-relaxed text-foreground/60 sm:text-lg">
                        GhostSweep uses transient, RAM-only processing. Your raw email data is never
                        stored, never sold, never shared. Privacy isn't a feature. It's the architecture.
                    </p>

                    <ul className="mt-10 divide-y divide-border border-y border-border">
                        {[
                            {
                                icon: ShieldCheck,
                                title: "CASA Tier 2 verified",
                                text: "The security assessment Google requires for apps that access sensitive Gmail data.",
                            },
                            {
                                icon: EyeOff,
                                title: "Transient processing",
                                text: "Scanned, extracted, deleted. Your raw email never touches permanent storage.",
                            },
                            {
                                icon: Lock,
                                title: "Encrypted end to end",
                                text: "256-bit encryption on every connection, in transit and at rest.",
                            },
                        ].map((item) => (
                            <li key={item.title} className="flex gap-4 py-5">
                                <item.icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
                                <div>
                                    <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                                    <p className="mt-1 text-sm leading-relaxed text-foreground/60">{item.text}</p>
                                </div>
                            </li>
                        ))}
                    </ul>

                    <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
                        <span className="inline-flex items-center gap-2 text-foreground/70">
                            <GmailLogo className="h-4 w-4" aria-hidden />
                            Google verified app
                        </span>
                        <Link href="/security" className={TEXT_LINK}>
                            Read our security model
                            <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                    </div>
                </div>

                <AccessPanel />
            </div>
        </section>
    );
}

// ─── Pricing ───────────────────────────────────────────────────
// Three choices: try it, clean up once, or stay protected. Pro Monthly and Pro Annual are
// the same product, so they share one card with a billing toggle. Prices and features come
// from lib/plans.ts so the site, billing page and paywall always agree.
type Billing = "annual" | "monthly";

function PlanFeatures({ items }: { items: string[] }) {
    return (
        <ul className="mt-7 flex-1 space-y-3 border-t border-border pt-7">
            {items.map((text) => (
                <li key={text} className="flex items-start gap-3 text-sm leading-snug text-foreground/75">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                    {text}
                </li>
            ))}
        </ul>
    );
}

function PlanPrice({ price, period, note }: { price: string; period?: string; note: string }) {
    return (
        <>
            <div className="mt-6 flex items-baseline gap-1">
                <span className="text-4xl font-semibold tracking-tight tabular-nums text-foreground">{price}</span>
                {period && <span className="text-sm text-foreground/50">{period}</span>}
            </div>
            <p className="mt-1.5 min-h-5 text-xs text-foreground/50">{note}</p>
        </>
    );
}

function PlanButton({ href, primary, children }: { href: string; primary?: boolean; children: React.ReactNode }) {
    return (
        <Link
            href={href}
            onClick={() => trackFunnel({ name: "homepage_cta_clicked", props: { placement: `pricing:${href}` } })}
            className={`mt-8 flex h-11 w-full items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-card ${
                primary
                    ? "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
                    : "border border-border bg-card text-foreground hover:bg-foreground/[0.04]"
            }`}
        >
            {children}
        </Link>
    );
}

function PricingSection() {
    // Annual first, shown per month: annual subscribers stay far longer than monthly ones, and
    // leading with the yearly total put people off
    const [billing, setBilling] = useState<Billing>("annual");
    const buster = PAID_PLANS.buster;
    const pro = billing === "annual" ? PAID_PLANS.sentinel : PAID_PLANS.pro;
    const proPrice =
        billing === "annual"
            ? {
                  price: ANNUAL_MONTHLY_EQUIVALENT.replace("/mo", ""),
                  period: "/mo",
                  note: `${PAID_PLANS.sentinel.price} billed yearly · save ${ANNUAL_SAVINGS_PERCENT}%`,
              }
            : { price: pro.price, period: pro.period, note: pro.note };
    const proFeatures =
        billing === "annual"
            ? [...PAID_PLANS.pro.features, ...PAID_PLANS.sentinel.features.slice(1)]
            : PAID_PLANS.pro.features;

    return (
        <section className={`${SECTION} scroll-mt-16`} id="pricing">
            <div className={CONTAINER}>
                <SectionHeading
                    eyebrow="Pricing"
                    title="Start free."
                    muted="Pay only to clean up."
                    description="Your first scan costs nothing. Upgrade if you want the full list and the tools to act on it. Deletion requests go from your own Gmail or Outlook, so every reply lands in your inbox, not ours."
                />

                <div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)] md:grid-cols-3 md:divide-x md:divide-y-0">
                    {/* Free */}
                    <div className="flex flex-col p-6 sm:p-8">
                        <h3 className="text-base font-semibold text-foreground">{FREE_PLAN.name}</h3>
                        <p className="mt-1 text-sm text-foreground/55">See what&apos;s out there.</p>
                        <PlanPrice price={FREE_PLAN.price} note={FREE_PLAN.note} />
                        <PlanFeatures items={FREE_PLAN.features.filter((f) => !f.locked).map((f) => f.text)} />
                        <PlanButton href={SIGNUP_HREF}>Start free</PlanButton>
                    </div>

                    {/* Buster — one-off */}
                    <div className="flex flex-col p-6 sm:p-8">
                        <h3 className="text-base font-semibold text-foreground">{buster.name}</h3>
                        <p className="mt-1 text-sm text-foreground/55">One full cleanup, paid once.</p>
                        <PlanPrice price={buster.price} note={buster.note} />
                        <PlanFeatures items={buster.features} />
                        <PlanButton href="/login?mode=signup&plan=buster">{buster.cta}</PlanButton>
                        <p className="mt-3 text-xs leading-relaxed text-foreground/45">{BUSTER_REFUND_NOTE}</p>
                    </div>

                    {/* Pro — ongoing */}
                    <div className="relative flex flex-col bg-primary/[0.035] p-6 shadow-[inset_0_2px_0_0_var(--primary)] sm:p-8">
                        <div className="flex items-center justify-between gap-3">
                            <h3 className="text-base font-semibold text-foreground">Pro</h3>
                            <div
                                role="radiogroup"
                                aria-label="Billing period"
                                className="inline-flex rounded-md border border-border bg-card p-0.5 text-xs"
                            >
                                {(["annual", "monthly"] as const).map((b) => (
                                    <button
                                        key={b}
                                        type="button"
                                        role="radio"
                                        aria-checked={billing === b}
                                        onClick={() => setBilling(b)}
                                        className={`rounded-[5px] px-2.5 py-1 font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                                            billing === b ? "bg-foreground text-background" : "text-foreground/55 hover:text-foreground"
                                        }`}
                                    >
                                        {b}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <p className="mt-1 text-sm text-foreground/55">Unlimited deletions, automatic follow-ups and a monthly ghost report.</p>
                        <PlanPrice price={proPrice.price} period={proPrice.period} note={proPrice.note} />
                        <PlanFeatures items={proFeatures} />
                        <PlanButton primary href={`/login?mode=signup&plan=${billing}`}>{pro.cta}</PlanButton>
                    </div>
                </div>

                <p className="mt-6 inline-flex items-center gap-2 text-sm text-foreground/50">
                    <Lock className="h-3.5 w-3.5" aria-hidden />
                    {CHECKOUT_REASSURANCE}
                </p>
            </div>
        </section>
    );
}

// ─── FAQ ────────────────────────────────────────────────────────
function FAQSection() {
    return (
        <section className={`${SECTION} scroll-mt-16`} id="faq">
            <div className={`${CONTAINER} grid gap-10 lg:grid-cols-[1fr_2fr] lg:gap-20`}>
                <div>
                    <p className={`${EYEBROW} mb-4`}>FAQ</p>
                    <h2 className="text-3xl font-semibold leading-[1.1] tracking-tight text-foreground sm:text-5xl">
                        Common questions
                    </h2>
                    <p className="mt-5 text-sm leading-relaxed text-foreground/55">
                        Something else?{" "}
                        <a href="mailto:support@ghostsweep.com" className="font-medium text-primary underline-offset-4 hover:underline">
                            support@ghostsweep.com
                        </a>
                    </p>
                </div>
                <div className="divide-y divide-border border-y border-border">
                    {FAQS.map((faq) => (
                        <details key={faq.q} className="group py-1 [&_summary::-webkit-details-marker]:hidden">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-sm py-5 text-left text-base font-medium text-foreground transition-colors hover:text-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                                {faq.q}
                                <ChevronDown className="h-4 w-4 shrink-0 text-foreground/40 transition-transform duration-200 group-open:rotate-180" aria-hidden />
                            </summary>
                            <p className="max-w-2xl pb-6 text-sm leading-relaxed text-foreground/60">{faq.a}</p>
                        </details>
                    ))}
                </div>
            </div>
        </section>
    );
}

// ─── Founder ───────────────────────────────────────────────────
function FounderSection() {
    return (
        <section className={SECTION} id="founder">
            <div className={container("max-w-4xl")}>
                <figure className="flex flex-col items-center gap-10 md:flex-row md:items-start md:gap-14">
                    <div className="relative h-40 w-40 shrink-0 overflow-hidden rounded-xl border border-border bg-card md:h-48 md:w-48">
                        <Image
                            src="https://ghostsweep.t3.storage.dev/f1789004-4f47-4d23-a5c9-d66f62e532f3.jpg"
                            alt="Joel Komieter — Founder of GhostSweep"
                            fill
                            sizes="192px"
                            className="object-cover"
                        />
                    </div>

                    <div className="flex-1 text-center md:text-left">
                        <p className={`${EYEBROW} mb-5`}>Why GhostSweep exists</p>
                        <blockquote className="text-xl font-medium leading-relaxed tracking-tight text-foreground sm:text-2xl">
                            &ldquo;In 2023, a sketchy online store I'd forgotten about led to someone trying to
                            use my credit card. When I checked, I had 15+ forgotten shopping accounts
                            alone. I built GhostSweep so nobody has to find out the hard way.&rdquo;
                        </blockquote>
                        <figcaption className="mt-7 flex flex-col items-center gap-4 sm:flex-row sm:justify-center md:justify-start">
                            <div>
                                <p className="text-sm font-semibold text-foreground">Joel Komieter</p>
                                <p className="text-sm text-foreground/55">Founder & Engineer</p>
                            </div>
                            <span className="hidden h-8 w-px bg-border sm:block" aria-hidden />
                            <div className="flex items-center gap-5">
                                <Link href="/about" className={TEXT_LINK}>
                                    Read my story
                                    <ArrowRight className="h-3.5 w-3.5" />
                                </Link>
                                <a
                                    href="https://www.linkedin.com/in/joelkomieter"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-sm text-sm text-foreground/55 transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                                >
                                    <Linkedin className="h-3.5 w-3.5" aria-hidden />
                                    LinkedIn
                                </a>
                            </div>
                        </figcaption>
                    </div>
                </figure>
            </div>
        </section>
    );
}

// ─── Final CTA ─────────────────────────────────────────────────
function FinalCTA() {
    return (
        <section className={SECTION}>
            <div className={`${container("max-w-3xl")} text-center`}>
                <h2 className="text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-foreground sm:text-6xl">
                    Your digital life is messier than you think.{" "}
                    <span className="text-foreground/40">Clean it up.</span>
                </h2>
                <p className="mx-auto mt-6 max-w-lg text-base leading-relaxed text-foreground/60 sm:text-lg">
                    One scan shows every forgotten account, shadow profile, breach risk,
                    and dollar hiding in your inbox.
                </p>
                <div className="mt-10">
                    <PrimaryCTA size="lg" placement="final_cta">
                        Get my free scan
                    </PrimaryCTA>
                </div>
                <p className="mt-6 text-xs text-foreground/50">
                    CASA Tier 2 verified · Never changes your inbox · Full emails never kept · Never sold
                </p>
            </div>
        </section>
    );
}

// ─── Sticky mobile CTA (appears once the hero is out of view) ──
function StickyMobileCTA() {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const onScroll = () => setVisible(window.scrollY > 640);
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    return (
        <div
            className={`fixed bottom-0 left-0 right-0 z-50 transition-transform duration-300 md:hidden ${
                visible ? "translate-y-0" : "translate-y-full"
            }`}
        >
            <div className="border-t border-border bg-background/90 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md">
                <Link
                    href={SIGNUP_HREF}
                    tabIndex={visible ? undefined : -1}
                    onClick={() => trackFunnel({ name: "homepage_cta_clicked", props: { placement: "sticky_mobile" } })}
                    className="flex w-full items-center justify-center gap-2 rounded-md bg-primary py-3.5 text-sm font-medium text-primary-foreground shadow-sm transition active:scale-[0.98]"
                >
                    Start free scan
                    <ArrowRight className="h-4 w-4" />
                </Link>
                <p className="mt-1.5 text-center text-[11px] text-foreground/50">
                    Free · No credit card · Revoke anytime
                </p>
            </div>
        </div>
    );
}

// ─── Page ──────────────────────────────────────────────────────
// Story order: the promise and a personal result, the real product, what it does, how it
// works, a live try, why it's safe, who built it, the price, then questions and a last ask.
export default function HomePageClient({ latestBlogs }: { latestBlogs?: React.ReactNode }) {
    return (
        <main className="min-h-screen bg-background">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
            />
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
            />
            <Script
                id="qurius-widget"
                src="https://qurius.app/widget-iframe-embed.js"
                strategy="afterInteractive"
                data-id="535e5bb2-be38-453d-acfd-1fc9e0f37888"
                data-key="315c76c9fbd4cb83cdb225d1c9b0cf0138a42ec10f1650597edf8063aaa85fcd"
                data-plan="pro"
                data-theme="auto"
                data-primary-color="#1F5F4A"
            />

            <Hero />
            <ProductDemo />
            <WhatWeDoSection />
            <HowItWorksSection />
            <IdentityShadowSection />
            <PrivacySection />
            <FounderSection />
            <PricingSection />
            <TestimonialsSection />
            <FAQSection />
            {latestBlogs}
            <FinalCTA />

            <SiteFooter />

            {/* Mobile spacer so the sticky CTA never covers the footer */}
            <div className="h-24 md:hidden" />
            <StickyMobileCTA />
        </main>
    );
}

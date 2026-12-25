import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, FileText, Gift, MessageSquareReply, ScanSearch, Send, ShieldAlert } from "lucide-react";
import { CONTAINER, SECTION, SectionHeading, container } from "../_components/marketing-layout";
import PricingSection from "../_components/pricing-section";
import SiteFooter from "../_components/site-footer";
import { FAQS, faqSchema } from "./content";
import SignupCta from "./signup-cta";

const URL = "https://www.ghostsweep.com/saymine-alternative";
const title = "SayMine Alternative: Find and Delete Old Accounts | GhostSweep";
const description =
    "Looking for a SayMine alternative? GhostSweep finds the accounts tied to your inbox, checks for breaches and helps you delete the ones you don't need.";
const image = "https://znlaksqttxokoeavwqjf.supabase.co/storage/v1/object/public/news/ghost-svgrepo-com.png";

// openGraph and twitter replace the root layout's objects (they aren't merged), so they're complete here.
export const metadata: Metadata = {
    title,
    description,
    alternates: { canonical: URL },
    openGraph: {
        title,
        description,
        url: URL,
        type: "website",
        siteName: "GhostSweep",
        locale: "en_US",
        images: [{ url: image, width: 1200, height: 630, alt: "GhostSweep", type: "image/png" }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image], creator: "@ghostsweep" },
};

// No per-request data: prices and free plan limits come from lib/plans.ts.
export const dynamic = "force-static";

const FEATURES = [
    { icon: ScanSearch, text: "Find old accounts from your inbox" },
    { icon: ShieldAlert, text: "See which breaches your email appears in" },
    {
        icon: Send,
        text: "Send deletion requests from your own email to companies that take them by email, once you've reviewed and approved them",
    },
    { icon: FileText, text: "Get the deletion page and steps for companies that make you do it yourself" },
    { icon: MessageSquareReply, text: "Track replies to your requests" },
    { icon: Gift, text: "Find gift cards, rewards and subscriptions you forgot about" },
];

const STEPS = [
    "Connect Gmail or Outlook.",
    "Review your accounts.",
    "Choose what to delete, then review and approve your requests.",
];

const PRIVACY = [
    "Emails are processed in memory; full emails are never kept",
    "Your data is never sold",
    "GhostSweep never moves or deletes your email, and only sends deletion requests and follow-ups you've approved",
    "CASA Tier 2 verified",
    "You can revoke access anytime",
];

export default function SayMineAlternativePage() {
    return (
        <div>
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />

            <section className="py-20 sm:py-28 lg:py-32">
                <div className={`${container("max-w-3xl")} text-center`}>
                    <h1 className="text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-foreground sm:text-6xl">
                        Looking for a SayMine alternative?
                    </h1>
                    <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-foreground/60 sm:text-lg">
                        SayMine&apos;s consumer app is now part of McAfee. GhostSweep finds the accounts tied to your
                        inbox, shows which breaches your email is in, and helps you delete what you no longer use.
                    </p>
                    <div className="mt-10">
                        <SignupCta placement="hero" />
                    </div>
                    <p className="mt-5 text-sm text-foreground/60">Free to start. Works with Gmail and Outlook.</p>
                </div>
            </section>

            <section className={SECTION}>
                <div className={CONTAINER}>
                    <SectionHeading eyebrow="What you get" title="What you can do with GhostSweep" />
                    <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-border bg-border shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:grid-cols-2 lg:grid-cols-3">
                        {FEATURES.map((f) => (
                            <li key={f.text} className="bg-card p-6 sm:p-8">
                                <f.icon className="mb-5 h-5 w-5 text-primary" aria-hidden />
                                <p className="text-base leading-relaxed text-foreground">{f.text}</p>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            <section className={SECTION}>
                <div className={CONTAINER}>
                    <SectionHeading eyebrow="Three steps" title="How it works" />
                    <ol className="grid grid-cols-1 gap-10 sm:grid-cols-3 sm:gap-8">
                        {STEPS.map((step, i) => (
                            <li key={step} className="border-t border-foreground/80 pt-5 dark:border-foreground/60">
                                <span className="text-sm font-semibold tabular-nums text-foreground" aria-hidden>
                                    {i + 1}
                                </span>
                                <p className="mt-4 text-lg font-semibold tracking-tight text-foreground">{step}</p>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>

            <section className={SECTION}>
                <div className={`${CONTAINER} grid gap-10 lg:grid-cols-2 lg:gap-20`}>
                    <SectionHeading eyebrow="Privacy" title="Your inbox stays yours" />
                    <div>
                        <ul className="divide-y divide-border border-y border-border">
                            {PRIVACY.map((text) => (
                                <li key={text} className="flex items-start gap-4 py-4 text-base leading-relaxed text-foreground/75">
                                    <Check className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden />
                                    {text}
                                </li>
                            ))}
                        </ul>
                        <Link
                            href="/security"
                            className="mt-8 inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        >
                            Read how we protect your data
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                    </div>
                </div>
            </section>

            <PricingSection signupRef="saymine" />

            <section className={`${SECTION} scroll-mt-16`} id="faq">
                <div className={`${CONTAINER} grid gap-10 lg:grid-cols-[1fr_2fr] lg:gap-20`}>
                    <SectionHeading eyebrow="FAQ" title="Common questions" />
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

            <section className={SECTION}>
                <div className={`${container("max-w-3xl")} text-center`}>
                    <h2 className="text-3xl font-semibold leading-[1.1] tracking-tight text-foreground sm:text-5xl">
                        See what&apos;s still tied to your inbox
                    </h2>
                    <div className="mt-10">
                        <SignupCta placement="final" />
                    </div>
                </div>
            </section>

            <p className={`${CONTAINER} pb-8 text-center text-xs leading-relaxed text-foreground/60`}>
                SayMine and McAfee are trademarks of their respective owners. GhostSweep is not affiliated with either.
            </p>
            <SiteFooter />
        </div>
    );
}

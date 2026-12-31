"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Lock } from "lucide-react";
import { ANNUAL_MONTHLY_EQUIVALENT, ANNUAL_SAVINGS_PERCENT, BUSTER_REFUND_NOTE, CHECKOUT_REASSURANCE, FREE_PLAN, PAID_PLANS, PERSONAL_USE_NOTE } from "@/lib/plans";
import { trackFunnel } from "@/lib/analytics";
import type { SignupSource } from "@/lib/signup-source";
import { CONTAINER, SECTION, SectionHeading } from "./marketing-layout";

const SIGNUP_HREF = "/login?mode=signup";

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

function PlanPrice({ price, period, note, alt, strongNote }: { price: string; period?: string; note: string; alt?: string; strongNote?: boolean }) {
    return (
        <>
            <div className="mt-6 flex items-baseline gap-1">
                <span className="text-4xl font-semibold tracking-tight tabular-nums text-foreground">{price}</span>
                {period && <span className="text-sm text-foreground/60">{period}</span>}
            </div>
            <p className={`mt-1.5 min-h-5 ${strongNote ? "text-sm font-medium text-foreground" : "text-xs text-foreground/60"}`}>{note}</p>
            {alt && <p className="mt-0.5 text-xs text-foreground/60">{alt}</p>}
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

/** The pricing section: the homepage's #pricing and the /pricing page (where its heading is the h1). */
export default function PricingSection({
    headingAs = "h2",
    signupRef,
}: {
    headingAs?: "h1" | "h2";
    /** Landing pages: adds ref= to the sign-up links (lib/signup-source.ts) */
    signupRef?: SignupSource;
}) {
    const refParam = signupRef ? `&ref=${signupRef}` : "";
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
                  alt: `or ${PAID_PLANS.pro.price}${PAID_PLANS.pro.period} billed monthly`,
              }
            : {
                  price: pro.price,
                  period: pro.period,
                  note: pro.note,
                  alt: `or ${PAID_PLANS.sentinel.price}${PAID_PLANS.sentinel.period} billed yearly · save ${ANNUAL_SAVINGS_PERCENT}%`,
              };
    const proFeatures =
        billing === "annual"
            ? [...PAID_PLANS.pro.features, ...PAID_PLANS.sentinel.features.slice(1)]
            : PAID_PLANS.pro.features;

    return (
        <section className={`${SECTION} scroll-mt-16`} id="pricing">
            <div className={CONTAINER}>
                <SectionHeading
                    as={headingAs}
                    eyebrow="Pricing"
                    title="Start free."
                    muted="Pay only to clean up."
                    description="Your first scan costs nothing. Upgrade if you want the full list and the tools to act on it. Deletion requests go from your own Gmail or Outlook, so every reply lands in your inbox, not ours."
                />

                <div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)] md:grid-cols-3 md:divide-x md:divide-y-0">
                    {/* Free */}
                    <div className="flex flex-col p-6 sm:p-8">
                        <h3 className="text-base font-semibold text-foreground">{FREE_PLAN.name}</h3>
                        <p className="mt-1 text-sm text-foreground/60">See what&apos;s out there.</p>
                        <PlanPrice price={FREE_PLAN.price} note={FREE_PLAN.note} />
                        <PlanFeatures items={FREE_PLAN.features.filter((f) => !f.locked).map((f) => f.text)} />
                        <PlanButton href={`${SIGNUP_HREF}${refParam}`}>Start free</PlanButton>
                    </div>

                    {/* Buster — one-off */}
                    <div className="flex flex-col p-6 sm:p-8">
                        <h3 className="text-base font-semibold text-foreground">{buster.name}</h3>
                        <p className="mt-1 text-sm text-foreground/60">One full cleanup, paid once.</p>
                        <PlanPrice price={buster.price} note={buster.note} />
                        <PlanFeatures items={buster.features} />
                        <PlanButton href={`/login?mode=signup&plan=buster${refParam}`}>{buster.cta}</PlanButton>
                        <p className="mt-3 text-xs leading-relaxed text-foreground/60">{BUSTER_REFUND_NOTE}</p>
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
                                            billing === b ? "bg-foreground text-background" : "text-foreground/60 hover:text-foreground"
                                        }`}
                                    >
                                        {b}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <p className="mt-1 text-sm text-foreground/60">Unlimited deletion requests by email, automatic follow-ups and a monthly ghost report.</p>
                        <PlanPrice price={proPrice.price} period={proPrice.period} note={proPrice.note} alt={proPrice.alt} strongNote={billing === "annual"} />
                        <PlanFeatures items={proFeatures} />
                        <PlanButton primary href={`/login?mode=signup&plan=${billing}${refParam}`}>{`${pro.cta}, ${pro.price}${pro.period}`}</PlanButton>
                    </div>
                </div>

                <p className="mt-6 inline-flex items-center gap-2 text-sm text-foreground/60">
                    <Lock className="h-3.5 w-3.5" aria-hidden />
                    {CHECKOUT_REASSURANCE}
                </p>
                <p className="mt-2 text-sm text-foreground/60">{PERSONAL_USE_NOTE}</p>
            </div>
        </section>
    );
}

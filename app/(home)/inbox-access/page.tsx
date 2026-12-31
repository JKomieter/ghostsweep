import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ChevronDown, X } from "lucide-react";
import { CONTAINER, SECTION, SectionHeading, container } from "../_components/marketing-layout";
import SiteFooter from "../_components/site-footer";
import { FAQS, KEPT, LATER, LEAVE, NOT_KEPT, STEPS, faqSchema } from "./content";

const URL = "https://www.ghostsweep.com/inbox-access";
const title = "What Happens When You Connect Your Inbox | GhostSweep";
const description =
    "What GhostSweep reads when you connect Gmail or Outlook, what it keeps, what it can't do, and how to disconnect or delete everything.";
const image = "https://www.ghostsweep.com/share-image.png";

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

export const dynamic = "force-static";

const TEXT_LINK =
    "rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

export default function InboxAccessPage() {
    return (
        <div>
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />

            <section className="py-20 sm:py-28">
                <div className={CONTAINER}>
                    <h1 className="max-w-3xl text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-foreground sm:text-6xl">
                        What happens when you connect your inbox
                    </h1>
                    <p className="mt-6 max-w-xl text-base leading-relaxed text-foreground/65 sm:text-lg">
                        Giving an app access to your email is a big ask. Here&apos;s what we read, what we keep and how to
                        stop it, so you can decide first.
                    </p>
                </div>
            </section>

            <section className={SECTION}>
                <div className={CONTAINER}>
                    <SectionHeading eyebrow="During a scan" title="Step by step" />
                    <ol className="grid grid-cols-1 gap-x-16 gap-y-10 sm:grid-cols-2">
                        {STEPS.map((step, i) => (
                            <li key={step.title} className="border-t border-foreground/80 pt-5 dark:border-foreground/60">
                                <span className="text-sm font-semibold tabular-nums text-foreground" aria-hidden>
                                    {i + 1}
                                </span>
                                <h3 className="mt-3 text-lg font-semibold tracking-tight text-foreground">{step.title}</h3>
                                <p className="mt-2 text-base leading-relaxed text-foreground/65">{step.text}</p>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>

            <section className={SECTION}>
                <div className={`${CONTAINER} grid gap-10 lg:grid-cols-[1fr_2fr] lg:gap-20`}>
                    <SectionHeading eyebrow="Storage" title="What we keep" />
                    <div>
                        <dl className="divide-y divide-border border-y border-border">
                            {KEPT.map((row) => (
                                <div key={row.what} className="grid gap-1 py-5 sm:grid-cols-[13rem_1fr] sm:gap-6">
                                    <dt className="text-base font-medium text-foreground">{row.what}</dt>
                                    <dd className="text-base leading-relaxed text-foreground/65">{row.detail}</dd>
                                </div>
                            ))}
                        </dl>
                        <h3 className="mt-12 text-lg font-semibold tracking-tight text-foreground">What we don&apos;t keep</h3>
                        <ul className="mt-4 space-y-3">
                            {NOT_KEPT.map((text) => (
                                <li key={text} className="flex items-start gap-3 text-base leading-relaxed text-foreground/75">
                                    <X className="mt-1 h-4 w-4 shrink-0 text-foreground/50" aria-hidden />
                                    {text}
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            </section>

            <section className={SECTION}>
                <div className={`${CONTAINER} grid gap-10 lg:grid-cols-[1fr_2fr] lg:gap-20`}>
                    <SectionHeading eyebrow="After the scan" title="When we look again" />
                    <dl className="divide-y divide-border border-y border-border">
                        {LATER.map((row) => (
                            <div key={row.when} className="grid gap-1 py-5 sm:grid-cols-[13rem_1fr] sm:gap-6">
                                <dt className="text-base font-medium text-foreground">{row.when}</dt>
                                <dd className="text-base leading-relaxed text-foreground/65">{row.text}</dd>
                            </div>
                        ))}
                    </dl>
                </div>
            </section>

            <section className={SECTION}>
                <div className={CONTAINER}>
                    <SectionHeading eyebrow="Your choice" title="How to stop or delete everything" />
                    <ul className="grid grid-cols-1 gap-10 sm:grid-cols-3 sm:gap-8">
                        {LEAVE.map((item) => (
                            <li key={item.title} className="border-t border-foreground/80 pt-5 dark:border-foreground/60">
                                <h3 className="text-lg font-semibold tracking-tight text-foreground">{item.title}</h3>
                                <p className="mt-2 text-base leading-relaxed text-foreground/65">{item.text}</p>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            <section className={`${SECTION} scroll-mt-16`} id="faq">
                <div className={`${CONTAINER} grid gap-10 lg:grid-cols-[1fr_2fr] lg:gap-20`}>
                    <SectionHeading eyebrow="FAQ" title="Common questions" />
                    <div className="divide-y divide-border border-y border-border">
                        {FAQS.map((faq) => (
                            <details key={faq.q} className="group py-1 [&_summary::-webkit-details-marker]:hidden">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-sm py-5 text-left text-base font-medium text-foreground transition-colors hover:text-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                                    {faq.q}
                                    <ChevronDown className="h-4 w-4 shrink-0 text-foreground/60 transition-transform duration-200 group-open:rotate-180" aria-hidden />
                                </summary>
                                <p className="max-w-2xl pb-6 text-base leading-relaxed text-foreground/65">{faq.a}</p>
                            </details>
                        ))}
                    </div>
                </div>
            </section>

            <section className={SECTION}>
                <div className={CONTAINER}>
                    <h2 className="max-w-2xl text-3xl font-semibold leading-[1.1] tracking-tight text-foreground sm:text-5xl">
                        Ready when you are
                    </h2>
                    <p className="mt-5 max-w-xl text-base leading-relaxed text-foreground/65 sm:text-lg">
                        The free plan includes one inbox scan a month. More detail is in our{" "}
                        <Link href="/privacy" className={TEXT_LINK}>privacy policy</Link> and on our{" "}
                        <Link href="/security" className={TEXT_LINK}>security page</Link>.
                    </p>
                    <Link
                        href="/login?mode=signup"
                        className="mt-8 inline-flex h-12 items-center justify-center gap-2 rounded-md bg-primary px-8 text-base font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                        Start free scan
                        <ArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                </div>
            </section>

            <SiteFooter />
        </div>
    );
}

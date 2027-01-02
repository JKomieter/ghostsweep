// app/dashboard/billing/success/page.tsx
export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import type Stripe from "stripe";
import stripe from "@/lib/stripe";
import TrackFunnelEvent from "@/components/track-funnel-event";
import { BEFORE_FIRST_RESULTS, WITH_RESULTS } from "@/lib/first-results";
import { PAID_PLANS, type PaidPlanId } from "@/lib/plans";
import { createClient } from "@/utils/supabase/server";
import { ArrowUpRight, Check, Info, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import ReadyRequests from "../../_components/deletion_requests/ready_requests";
import { PageShell, Panel, Pill, DetailList, SectionLabel } from "@/components/app/surface";

type StatusTone = "success" | "neutral" | "danger";

const STATUS_CONTENT_MAP: Record<string, { title: string; subtitle: string; tone: StatusTone; icon: LucideIcon }> = {
    succeeded: {
        title: "You’re all set.",
        subtitle: "Your plan will activate shortly — usually within a few seconds.",
        tone: "success",
        icon: Check,
    },
    processing: {
        title: "Payment processing…",
        subtitle: "This can take a minute. Your plan will activate once it clears.",
        tone: "neutral",
        icon: Info,
    },
    requires_payment_method: {
        title: "Payment failed.",
        subtitle: "Your payment wasn’t successful. Please try again.",
        tone: "danger",
        icon: X,
    },
    requires_action: {
        title: "Action required.",
        subtitle: "Additional authentication is required to complete payment.",
        tone: "neutral",
        icon: Info,
    },
    canceled: {
        title: "Payment canceled.",
        subtitle: "No worries — you can try again anytime.",
        tone: "danger",
        icon: X,
    },
    default: {
        title: "Something went wrong.",
        subtitle: "Please try again, or contact support if it keeps happening.",
        tone: "danger",
        icon: X,
    },
};

const ICON_TONES: Record<StatusTone, string> = {
    success: "bg-primary text-primary-foreground",
    neutral: "bg-foreground/[0.06] text-foreground/60",
    danger: "bg-red-500/10 text-red-600 dark:text-red-400",
};

function shortId(id: string) {
    if (!id) return "—";
    if (id.length <= 18) return id;
    return `${id.slice(0, 10)}…${id.slice(-6)}`;
}

export default async function SuccessPage({
    searchParams,
}: {
    searchParams: Promise<{ session_id?: string }>;
}) {
    const sessionId = (await searchParams)?.session_id;
    if (!sessionId) redirect("/dashboard/billing");

    const session = await stripe.checkout.sessions.retrieve(sessionId, {
        expand: ["payment_intent", "line_items"],
    });

    // If user hits success URL but never completed checkout
    if (session.status === "open") redirect("/dashboard/billing");

    // Subscription checkouts have no payment_intent on the session, so judge success by the
    // session itself; fall back to the payment intent only for one-time payments still in flight.
    const paymentIntent = session.payment_intent as Stripe.PaymentIntent | null;
    const sessionPaid =
        session.status === "complete" &&
        (session.payment_status === "paid" || session.payment_status === "no_payment_required");
    const piStatus = sessionPaid
        ? "succeeded"
        : paymentIntent?.status ?? (session.status === "complete" ? "processing" : "default");
    const ui = STATUS_CONTENT_MAP[piStatus] ?? STATUS_CONTENT_MAP.default;

    const customerEmail =
        session.customer_details?.email ??
        (typeof session.customer_email === "string" ? session.customer_email : null);

    const paymentIntentId = paymentIntent?.id ?? null;

    const isSuccess = piStatus === "succeeded";
    const isProcessing = piStatus === "processing";
    const isFailure =
        piStatus === "requires_payment_method" ||
        piStatus === "canceled" ||
        piStatus === "default";

    const purchasedPlan = session.metadata?.plan;
    const trackedPlan: PaidPlanId | null =
        purchasedPlan && purchasedPlan in PAID_PLANS ? (purchasedPlan as PaidPlanId) : null;

    const showStripeLink =
        process.env.NODE_ENV !== "production" && Boolean(paymentIntentId);

    const StatusIcon = ui.icon;

    // If this can't be read, the page works as it did before
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const finished = user
        ? await supabase.from("sweep_events").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "completed")
        : null;
    if (finished?.error) console.error("Couldn't check for a finished scan:", finished.error.message);
    const hasResults = !finished || !!finished.error || (finished.count ?? 0) > 0;

    return (
        <PageShell narrow>
            <div className="mx-auto max-w-2xl space-y-8">
                {isSuccess && trackedPlan && (
                    <TrackFunnelEvent
                        onceKey={`purchase:${session.id}`}
                        event={{
                            name: "purchase_completed",
                            props: {
                                plan: trackedPlan,
                                value: (session.amount_total ?? 0) / 100,
                                currency: (session.currency ?? "usd").toUpperCase(),
                                session_id: session.id,
                            },
                        }}
                    />
                )}

                {/* Status */}
                <header className="flex flex-col items-center pt-6 text-center sm:pt-10">
                    <div className={cn("flex h-14 w-14 items-center justify-center rounded-full", ICON_TONES[ui.tone])}>
                        <StatusIcon className="h-6 w-6" strokeWidth={2.25} aria-hidden />
                    </div>
                    <h1 className="mt-6 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{ui.title}</h1>
                    <p className="mt-2 max-w-md text-base text-foreground/60">{ui.subtitle}</p>
                    <p className="mt-4 text-sm text-foreground/60">
                        {customerEmail ? (
                            <>
                                Receipt will be sent to{" "}
                                <span className="font-medium text-foreground/80">{customerEmail}</span>.
                            </>
                        ) : (
                            <>Receipt will be sent to the email used at checkout.</>
                        )}
                    </p>
                </header>

                {/* The first thing to do with the plan, ready to approve */}
                {isSuccess && trackedPlan && <ReadyRequests bought={trackedPlan} />}

                {/* CTAs */}
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                    <Button asChild size="lg" className="sm:min-w-44">
                        <Link href="/dashboard">Go to dashboard</Link>
                    </Button>
                    {/* Nothing in the list before the first scan */}
                    {hasResults && (
                        <Button asChild size="lg" variant="outline" className="sm:min-w-44">
                            <Link href="/dashboard/accounts">View accounts</Link>
                        </Button>
                    )}
                </div>

                {isFailure && (
                    <Panel tone="danger">
                        <p className="text-sm font-medium text-red-700 dark:text-red-400">Need help?</p>
                        <p className="mt-1 text-sm text-foreground/65">
                            If your card was charged but your plan didn’t activate, email support with the session ID below.
                        </p>
                    </Panel>
                )}

                {/* What to do next */}
                {(isSuccess || isProcessing) && (
                    <Panel title="What to do next" flush>
                        <ol className="divide-y divide-border">
                            {(hasResults ? WITH_RESULTS : BEFORE_FIRST_RESULTS).map((step, i) => (
                                <li key={step} className="flex items-start gap-4 px-5 py-4 sm:px-6">
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-foreground/[0.05] text-xs font-medium tabular-nums text-foreground/60">
                                        {i + 1}
                                    </span>
                                    <span className="text-sm leading-relaxed text-foreground/75">{step}</span>
                                </li>
                            ))}
                        </ol>
                    </Panel>
                )}

                {/* Unlocks */}
                {isSuccess && (
                    <Panel title={trackedPlan ? `Included with ${PAID_PLANS[trackedPlan].name}` : "Now unlocked"}>
                        <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                            {(trackedPlan
                                ? PAID_PLANS[trackedPlan].features
                                : ["Full account list", "Every gift card & code unlocked", "Deletion request tracking", "Downloadable PDF privacy report"]
                            ).map((t) => (
                                <li key={t} className="flex items-start gap-2.5 text-sm text-foreground/75">
                                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                                    {t}
                                </li>
                            ))}
                        </ul>
                    </Panel>
                )}

                {/* Details */}
                <section className="space-y-3">
                    <SectionLabel>Payment details</SectionLabel>
                    <Panel flush>
                        <DetailList
                            items={[
                                {
                                    label: "Status",
                                    value: <Pill tone={ui.tone === "success" ? "success" : ui.tone === "danger" ? "danger" : "neutral"}>{piStatus}</Pill>,
                                },
                                {
                                    label: "Checkout session",
                                    value: <span className="font-mono text-xs text-foreground/80">{shortId(session.id)}</span>,
                                },
                                ...(paymentIntentId
                                    ? [
                                          {
                                              label: "Payment Intent",
                                              value: <span className="font-mono text-xs text-foreground/80">{shortId(paymentIntentId)}</span>,
                                          },
                                      ]
                                    : []),
                            ]}
                        />
                        {showStripeLink ? (
                            <div className="border-t border-border px-5 py-3 sm:px-6">
                                <a
                                    href={`https://dashboard.stripe.com/payments/${paymentIntentId}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline underline-offset-4"
                                >
                                    View in Stripe Dashboard <ArrowUpRight className="h-3.5 w-3.5" />
                                </a>
                            </div>
                        ) : null}
                    </Panel>
                </section>

                <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm">
                    <Link href="/dashboard/billing" className="text-foreground/60 hover:text-foreground">
                        Manage billing
                    </Link>
                    <a href="mailto:support@ghostsweep.com" className="text-foreground/60 hover:text-foreground">
                        Contact support
                    </a>
                </div>
            </div>
        </PageShell>
    );
}

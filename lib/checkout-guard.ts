// Stops one person ending up with two subscriptions. Our own plan row only updates once Stripe's webhook
// arrives, so checkouts open in two tabs could each be paid. Stripe is asked directly instead, and only
// the newest checkout stays payable.
import type Stripe from "stripe";
import { safeError } from "@/utils/safe-error";

type StripeClient = Pick<Stripe, "subscriptions" | "checkout">;

/** Why this customer can't buy a plan right now, or null. */
export async function subscriptionBlock(stripe: StripeClient, customerId: string): Promise<string | null> {
    // Without a status filter Stripe returns every subscription that hasn't been cancelled
    const { data } = await stripe.subscriptions.list({ customer: customerId, limit: 100 });
    if (data.some((s) => s.status === "active" || s.status === "trialing")) {
        return "You already have an active subscription. If you just paid, it can take a minute to show.";
    }
    if (data.some((s) => s.status === "past_due" || s.status === "unpaid")) {
        return "You already have a subscription, but its last payment failed. Update your card from your dashboard to keep it.";
    }
    return null;
}

/**
 * Closes the customer's checkouts opened before `session`, so only the newest can be paid. When two start
 * at once, both agree on which is newest. Returns false if one couldn't be closed: it may just have been paid.
 */
export async function closeOlderCheckouts(stripe: StripeClient, customerId: string, session: Pick<Stripe.Checkout.Session, "id" | "created">): Promise<boolean> {
    const { data } = await stripe.checkout.sessions.list({ customer: customerId, status: "open", limit: 100 });
    const older = data.filter((s) => s.created < session.created || (s.created === session.created && s.id < session.id));
    const results = await Promise.allSettled(older.map((s) => stripe.checkout.sessions.expire(s.id)));
    for (const r of results) {
        if (r.status === "rejected") console.warn("Couldn't close an older checkout:", safeError(r.reason));
    }
    return results.every((r) => r.status === "fulfilled");
}

/**
 * When a subscription ends: until when the customer's other one runs (ISO date, the latest if several), or
 * null if there's none. A past-due one still counts, as it does everywhere else while Stripe retries the card.
 */
export async function otherSubscriptionPaidUntil(stripe: Pick<Stripe, "subscriptions">, customerId: string, endedId: string): Promise<string | null> {
    const { data } = await stripe.subscriptions.list({ customer: customerId, limit: 100 });
    const ends = data
        .filter((s) => s.id !== endedId && ["active", "trialing", "past_due"].includes(s.status))
        .map((s) => s.items.data[0]?.current_period_end ?? 0);
    const latest = Math.max(0, ...ends);
    return latest > 0 ? new Date(latest * 1000).toISOString() : null;
}

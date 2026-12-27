// A renewal payment that failed, as Stripe sees it right now. Shown as a banner on the dashboard.
import type Stripe from "stripe";

export type PaymentProblem = {
    amount: number; // dollars
    currency: string;
    /** When Stripe tries the card again; null when it won't by itself */
    retryAt: string | null;
    /** Stripe's page for paying this invoice now, with any card */
    payUrl: string | null;
};

/**
 * The failed payment behind a past-due or unpaid subscription (latest_invoice expanded), or null.
 * A subscription that was never paid for ("incomplete") isn't one: that's an unfinished checkout.
 */
export function paymentProblem(subscriptions: Pick<Stripe.Subscription, "status" | "latest_invoice">[], now = new Date()): PaymentProblem | null {
    for (const s of subscriptions) {
        if (s.status !== "past_due" && s.status !== "unpaid") continue;
        const invoice = typeof s.latest_invoice === "object" ? s.latest_invoice : null;
        // Paid or written off since: nothing left for the user to fix
        if (!invoice || invoice.status !== "open" || invoice.amount_remaining <= 0) continue;
        const retry = invoice.next_payment_attempt ? new Date(invoice.next_payment_attempt * 1000) : null;
        return {
            amount: invoice.amount_remaining / 100,
            currency: invoice.currency.toUpperCase(),
            retryAt: retry && retry > now ? retry.toISOString() : null,
            payUrl: invoice.hosted_invoice_url ?? null,
        };
    }
    return null;
}

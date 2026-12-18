// Discounts applied when a checkout session is created (app/api/stripe/checkout_sessions/route.ts).
// Kept free of Stripe and Supabase calls so the rules can be tested on their own.
import { BUSTER_CREDIT_DAYS } from "@/lib/plans";

/** 50% off a referred friend's first payment. Created in Stripe on first use. */
export const REFERRAL_COUPON = {
    id: "ghostsweep-referral-50-once",
    percent_off: 50,
    duration: "once" as const,
    name: "50% off your first payment (referral)",
};

/** Coupon that takes a Buster Pass purchase of `cents` off the first Pro or Annual payment. */
export function busterCreditCoupon(cents: number) {
    return {
        id: `ghostsweep-buster-credit-${cents}`,
        amount_off: cents,
        currency: "usd",
        duration: "once" as const,
        name: "Your Buster Pass, credited",
    };
}

/**
 * Whether a referral code gives this user the friend's discount: the code belongs to someone else
 * and this is the user's first purchase of any kind.
 */
export function referralApplies(args: {
    referrerUserId: string | null | undefined;
    userId: string;
    lastPaymentAt: string | null | undefined;
}): boolean {
    return !!args.referrerUserId && args.referrerUserId !== args.userId && !args.lastPaymentAt;
}

/** A free month, as days of Pro for a referrer who has no subscription to credit. */
export const REFERRAL_FREE_DAYS = 30;

/**
 * How a referrer is rewarded when their friend pays:
 * - "stripe_credit": a month of Pro Monthly as Stripe balance (subscribers: off their next invoice;
 *   Buster owners: off their first Pro payment, keeping their pass as it is)
 * - "free_month": a free user gets Pro for REFERRAL_FREE_DAYS, extending any time they already have
 */
export function referralReward(referrer: {
    plan: "free" | "buster" | "pro" | "sentinel";
    stripeCustomerId: string | null | undefined;
}): "stripe_credit" | "free_month" {
    return referrer.plan !== "free" && referrer.stripeCustomerId ? "stripe_credit" : "free_month";
}

/** New renews_at for a free month: REFERRAL_FREE_DAYS after the later of now and the current end. */
export function freeMonthUntil(currentRenewsAt: string | null | undefined, now = new Date()): string {
    const current = currentRenewsAt ? new Date(currentRenewsAt).getTime() : 0;
    const from = Math.max(now.getTime(), Number.isFinite(current) ? current : 0);
    return new Date(from + REFERRAL_FREE_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export type PaidSessionLike = {
    mode: string | null;
    status: string | null;
    payment_status: string | null;
    amount_total: number | null;
    /** Unix seconds */
    created: number;
};

/**
 * What a Buster Pass owner paid for it, in cents, if they bought it within BUSTER_CREDIT_DAYS and are
 * now starting a subscription; otherwise 0. Takes the customer's checkout sessions from Stripe, so
 * the credit is what they were actually charged (after any discount), whatever the price was then.
 */
export function busterCreditCents(sessions: PaidSessionLike[], now = new Date()): number {
    const since = now.getTime() - BUSTER_CREDIT_DAYS * 24 * 60 * 60 * 1000;
    const paid = sessions
        .filter((s) => s.mode === "payment" && s.status === "complete" && s.payment_status === "paid")
        .filter((s) => s.created * 1000 >= since && (s.amount_total ?? 0) > 0)
        .sort((a, b) => b.created - a.created);
    return paid[0]?.amount_total ?? 0;
}

// Single source of truth for plan names, prices and features.
// Used by the marketing site, billing page, paywall and dashboard teasers so they never drift apart.
// Safe to import from client components (no Stripe price IDs or secrets here).

export type PlanId = "free" | "buster" | "pro" | "sentinel";
export type PaidPlanId = Exclude<PlanId, "free">;

/**
 * Scan credits granted by a one-time Buster Pass purchase. Kept at 1 so the pass is a
 * one-off cleanup and ongoing scanning stays a Pro feature. Must match the credit grant in
 * supabase/functions/update-subscription/index.ts.
 */
export const BUSTER_SCAN_CREDITS = 1;

/** "1 scan credit" / "3 scan credits" */
export function scanCreditsLabel(count: number): string {
    return `${count} scan credit${count === 1 ? "" : "s"}`;
}

/** Number of discovered accounts a free user can see before hitting the paywall. */
export const FREE_ACCOUNT_PREVIEW = 10;

/** Gift cards and rewards a free user can see (only the most valuable one shows its code). */
export const FREE_VALUE_PREVIEW = 10;

/** Newsletters a free user can see. */
export const FREE_NEWSLETTER_PREVIEW = 10;

/** Subscriptions a free user can see. */
export const FREE_SUBSCRIPTION_PREVIEW = 5;

/** Shadow profiles a free user can see. */
export const FREE_SHADOW_PROFILE_PREVIEW = 5;

/** Deletion requests GhostSweep sends for a free user each calendar month (UTC). Follow-ups don't count. */
export const FREE_DELETION_REQUESTS_PER_MONTH = 3;

/**
 * Deletion requests included with each Buster Pass purchase (counted from the purchase). Pro and Annual:
 * unlimited. Passes bought before this limit existed keep unlimited requests
 * (user_subscriptions.unlimited_deletion_requests).
 */
export const BUSTER_DELETION_REQUESTS = 10;

// Raw prices; the display strings below are built from these so nothing can drift.
// One month of Pro must not be a cheaper one-off cleanup than the Buster Pass, and Annual is the best
// value per month. Must match the Stripe prices in STRIPE_PRICE_BUSTER / _PRO / _SENTINEL.
// Existing subscribers keep the price they signed up at.
const BUSTER_PRICE = 14.99;
const PRO_MONTHLY_PRICE = 12.99;
const PRO_ANNUAL_PRICE = 89;

const usd = (n: number) => `$${n.toFixed(2)}`;

/** Raw USD prices, for structured data (display strings are in PAID_PLANS / FREE_PLAN). */
export const PRICES_USD = { free: 0, buster: BUSTER_PRICE, pro: PRO_MONTHLY_PRICE, sentinel: PRO_ANNUAL_PRICE } as const;

/** Pro Annual vs 12 × Pro Monthly, e.g. 43 */
export const ANNUAL_SAVINGS_PERCENT = Math.round((1 - PRO_ANNUAL_PRICE / (PRO_MONTHLY_PRICE * 12)) * 100);

/** Pro Annual expressed per month, e.g. "$7.41/mo" (rounded down, so it never overstates the saving) */
export const ANNUAL_MONTHLY_EQUIVALENT = `${usd(Math.floor((PRO_ANNUAL_PRICE / 12) * 100) / 100)}/mo`;

/**
 * Days after a Buster Pass purchase during which what was paid for it comes off the first Pro or Annual
 * payment (applied in app/api/stripe/checkout_sessions/route.ts).
 */
export const BUSTER_CREDIT_DAYS = 30;

/** Who GhostSweep is for, shown next to the prices so nobody buys it for the wrong job. */
export const PERSONAL_USE_NOTE = "For your personal inbox and accounts. Not a business security tool.";

/** Shown under every checkout button (homepage pricing and the in-app paywall). */
export const CHECKOUT_REASSURANCE = "Secure checkout by Stripe · Subscriptions cancel anytime";

/**
 * Payments aren't refundable: paying unlocks the full account list, gift cards and report right away,
 * and once someone has seen their results the service has been delivered. Shown on the Pro and Annual
 * Stripe checkout pages. Billing mistakes on our side (a double charge) are still refunded.
 */
export const NO_REFUND_NOTE = "Your full results unlock as soon as you pay, so payments are non-refundable. Cancel anytime to stop future renewals.";

/**
 * Days after buying a Buster Pass by mistake during which we switch it to the plan the user meant,
 * as long as no deletion request was sent with it. The pass itself isn't refundable: everything it
 * unlocks (accounts, gift cards, the PDF report) is delivered the moment it's paid for.
 */
export const BUSTER_SWITCH_DAYS = 7;

/** Shown next to the Buster Pass and on its Stripe checkout page. */
export const BUSTER_REFUND_NOTE = `One-time pass, unlocked immediately and non-refundable. Bought the wrong plan? Email us within ${BUSTER_SWITCH_DAYS} days, before sending any deletion request, and we'll switch you.`;

export type PaidPlan = {
    id: PaidPlanId;
    name: string;
    shortName: string;
    price: string;
    period: string;
    note: string;
    description: string;
    mode: "payment" | "subscription";
    /** Button label wherever this plan is bought */
    cta: string;
    features: string[];
};

export const PAID_PLANS: Record<PaidPlanId, PaidPlan> = {
    buster: {
        id: "buster",
        name: "Buster Pass",
        shortName: "Buster",
        price: usd(BUSTER_PRICE),
        period: "one-time",
        note: "Pay once. No subscription.",
        description: "A complete one-off privacy audit and cleanup.",
        mode: "payment",
        cta: "Get Buster Pass",
        features: [
            scanCreditsLabel(BUSTER_SCAN_CREDITS),
            "Every ghost account & gift card unlocked",
            "Deep-web shadow profile search",
            "Downloadable PDF privacy report",
            "Deletion page, contact or step-by-step guide for every account",
            `${BUSTER_DELETION_REQUESTS} email deletion requests, sent from your Gmail or Outlook and tracked`,
        ],
    },
    pro: {
        id: "pro",
        name: "Pro Monthly",
        shortName: "Pro",
        price: usd(PRO_MONTHLY_PRICE),
        period: "/mo",
        note: "Cancel anytime",
        description: "Unlimited deletions, automatic follow-ups and a monthly ghost report.",
        mode: "subscription",
        cta: "Start Pro Monthly",
        features: [
            "Everything in Buster, with unlimited scans",
            "Unlimited email deletion requests",
            "Automatic follow-ups when a company doesn't confirm",
            "Deletion report (PDF): every request and reply, as proof",
            "Monthly ghost report: new accounts, breaches, price rises and more",
            "Unlimited inbox connections",
            "Real-time breach alerts",
            "Weekly shadow web re-scan",
            "One-click newsletter unsubscribe",
        ],
    },
    sentinel: {
        id: "sentinel",
        name: "Pro Annual",
        shortName: "Annual",
        price: usd(PRO_ANNUAL_PRICE),
        period: "/yr",
        note: `Just ${ANNUAL_MONTHLY_EQUIVALENT}, billed yearly · save ${ANNUAL_SAVINGS_PERCENT}%`,
        description: "Everything in Pro at the best price per month.",
        mode: "subscription",
        cta: "Get Pro Annual",
        features: [
            "Everything in Pro Monthly",
            "Priority scan queue",
            "Gift card expiry alerts",
            "Priority deletion support",
        ],
    },
};

export const FREE_PLAN = {
    name: "Free",
    price: "$0",
    note: "Free forever",
    description: "See what's hiding in your inbox and across the web.",
    features: [
        { text: "1 inbox scan per month", locked: false },
        { text: "Breach summary for your email", locked: false },
        { text: `Preview of ${FREE_ACCOUNT_PREVIEW} ghost accounts`, locked: false },
        { text: `${FREE_DELETION_REQUESTS_PER_MONTH} email deletion requests a month`, locked: false },
        { text: "Import accounts from your password manager", locked: false },
        { text: "Full ghost account list", locked: true },
        { text: "PDF report, gift cards & deletion tools", locked: true },
    ],
};

/** Price in cents, e.g. 799 for Pro Monthly */
export function planPriceCents(plan: PaidPlanId): number {
    return Math.round(Number(PAID_PLANS[plan].price.replace(/[^0-9.]/g, "")) * 100);
}

export function isPaidPlan(plan: string | null | undefined): boolean {
    return plan === "buster" || plan === "pro" || plan === "sentinel";
}

/** Human label for the header/settings badge. */
export function planDisplayName(plan: string | null | undefined, creditsRemaining?: number): string {
    if (plan === "sentinel") return PAID_PLANS.sentinel.name;
    if (plan === "pro") return PAID_PLANS.pro.name;
    if (plan === "buster") return `Buster (${scanCreditsLabel(creditsRemaining ?? 0)} left)`;
    return "Free";
}

/**
 * Whether the plan just bought is on the account yet (Stripe tells us a few seconds after paying).
 * Annual is stored as "pro", so either counts for both.
 */
export function planIsActive(bought: PaidPlanId, current: PlanId): boolean {
    if (bought === "buster") return current !== "free";
    return current === "pro" || current === "sentinel";
}

/** Shape returned by GET /api/plan. */
export type PlanResponse = {
    current_plan: PlanId;
    scan_credits_remaining?: number;
    renews_at?: string | null;
    /** Buster Pass owners: until when the pass's price comes off the first Pro or Annual payment */
    buster_credit_until?: string | null;
};

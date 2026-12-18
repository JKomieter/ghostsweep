// Pricing, referrals and the Buster credit. Stripe showed: one month of Pro ($7.99) undercut the
// one-off Buster Pass ($12.99), so Pro was bought as a one-off cleanup and cancelled; and no referral
// ever reached a discount or a reward, because checkout read the referrer's row with the user's own
// client (RLS shows only your own row) and only paying referrers could be rewarded.
import { test } from "node:test";
import assert from "node:assert/strict";

const { PAID_PLANS, planPriceCents, ANNUAL_MONTHLY_EQUIVALENT, ANNUAL_SAVINGS_PERCENT, BUSTER_CREDIT_DAYS } = await import("../lib/plans.ts");
const { referralApplies, referralReward, freeMonthUntil, busterCreditCents, busterCreditCoupon, REFERRAL_COUPON, REFERRAL_FREE_DAYS } = await import("../lib/checkout-discounts.ts");
const { busterCreditUntil } = await import("../lib/entitlements.ts");

const NOW = new Date("2026-12-18T12:00:00Z");
const daysAgo = (n) => new Date(NOW.getTime() - n * 86400000);
const unix = (d) => Math.floor(d.getTime() / 1000);

test("one month of Pro is not a cheaper one-off cleanup than the Buster Pass", () => {
    assert.ok(planPriceCents("pro") >= planPriceCents("buster") - 200, "Pro Monthly should sit close to or above Buster");
    assert.ok(planPriceCents("sentinel") / 12 < planPriceCents("pro"), "Annual must be cheaper per month than Monthly");
});

test("the Annual per-month price never overstates the saving", () => {
    const perMonth = Number(ANNUAL_MONTHLY_EQUIVALENT.replace(/[^0-9.]/g, ""));
    assert.ok(perMonth * 12 <= planPriceCents("sentinel") / 100, `${ANNUAL_MONTHLY_EQUIVALENT} x 12 must not exceed the yearly price`);
    assert.ok(perMonth * 12 > planPriceCents("sentinel") / 100 - 0.12, "and must be within a cent a month of it");
    assert.match(ANNUAL_MONTHLY_EQUIVALENT, /^\$\d+\.\d{2}\/mo$/);
    const expected = Math.round((1 - planPriceCents("sentinel") / (planPriceCents("pro") * 12)) * 100);
    assert.equal(ANNUAL_SAVINGS_PERCENT, expected);
    assert.ok(PAID_PLANS.sentinel.note.includes(ANNUAL_MONTHLY_EQUIVALENT));
});

test("a referral code gives the friend's discount on a first purchase, never on your own code", () => {
    assert.equal(referralApplies({ referrerUserId: "a", userId: "b", lastPaymentAt: null }), true);
    assert.equal(referralApplies({ referrerUserId: "b", userId: "b", lastPaymentAt: null }), false, "own code");
    assert.equal(referralApplies({ referrerUserId: "a", userId: "b", lastPaymentAt: daysAgo(40).toISOString() }), false, "already paid before");
    assert.equal(referralApplies({ referrerUserId: null, userId: "b", lastPaymentAt: null }), false, "unknown code");
    assert.equal(REFERRAL_COUPON.percent_off, 50);
    assert.equal(REFERRAL_COUPON.duration, "once");
});

test("every referrer is rewarded: free users get a free month, paid plans get Stripe credit", () => {
    assert.equal(referralReward({ plan: "free", stripeCustomerId: null }), "free_month", "free referrer without a Stripe customer");
    assert.equal(referralReward({ plan: "free", stripeCustomerId: "cus_1" }), "free_month", "lapsed subscriber");
    assert.equal(referralReward({ plan: "pro", stripeCustomerId: "cus_1" }), "stripe_credit");
    assert.equal(referralReward({ plan: "sentinel", stripeCustomerId: "cus_1" }), "stripe_credit");
    assert.equal(referralReward({ plan: "buster", stripeCustomerId: "cus_1" }), "stripe_credit", "Buster keeps its pass; credit comes off Pro");
});

test("a free month starts now, or extends time the referrer already has", () => {
    const fromNow = new Date(freeMonthUntil(null, NOW)).getTime() - NOW.getTime();
    assert.equal(fromNow, REFERRAL_FREE_DAYS * 86400000);
    const expired = freeMonthUntil(daysAgo(10).toISOString(), NOW);
    assert.equal(new Date(expired).getTime() - NOW.getTime(), REFERRAL_FREE_DAYS * 86400000, "lapsed time isn't counted");
    const future = new Date(NOW.getTime() + 5 * 86400000).toISOString();
    assert.equal(new Date(freeMonthUntil(future, NOW)).getTime() - new Date(future).getTime(), REFERRAL_FREE_DAYS * 86400000);
});

test("a recent Buster Pass is credited at what was actually paid, an old one isn't", () => {
    const pass = (days, amount, extra = {}) => ({ mode: "payment", status: "complete", payment_status: "paid", amount_total: amount, created: unix(daysAgo(days)), ...extra });
    assert.equal(busterCreditCents([pass(3, 1299)], NOW), 1299, "bought at the old price: credit what they paid");
    assert.equal(busterCreditCents([pass(3, 1499)], NOW), 1499);
    assert.equal(busterCreditCents([pass(BUSTER_CREDIT_DAYS + 1, 1499)], NOW), 0, "outside the window");
    assert.equal(busterCreditCents([pass(3, 1499, { status: "expired", payment_status: "unpaid" })], NOW), 0, "abandoned checkout");
    assert.equal(busterCreditCents([{ ...pass(3, 1299), mode: "subscription" }], NOW), 0, "a subscription payment isn't a pass");
    assert.equal(busterCreditCents([pass(20, 1299), pass(2, 1499)], NOW), 1499, "the latest pass");
    assert.equal(busterCreditCoupon(1499).amount_off, 1499);
    assert.equal(busterCreditCoupon(1499).duration, "once");
});

test("the paywall's Buster credit window follows the purchase date", () => {
    const row = (days) => ({ current_plan: "buster", last_payment_at: daysAgo(days).toISOString() });
    assert.ok(busterCreditUntil(row(5), NOW));
    assert.equal(busterCreditUntil(row(BUSTER_CREDIT_DAYS + 1), NOW), null);
    assert.equal(busterCreditUntil({ current_plan: "free", last_payment_at: daysAgo(1).toISOString() }, NOW), null);
    assert.equal(busterCreditUntil({ current_plan: "buster", last_payment_at: null }, NOW), null);
});

test("checkout looks up the referrer with the admin client (RLS hides other users' rows)", async () => {
    const { readFile } = await import("node:fs/promises");
    const src = await readFile(new URL("../app/api/stripe/checkout_sessions/route.ts", import.meta.url), "utf8");
    const lookup = src.slice(src.indexOf('.eq("referral_code"') - 300, src.indexOf('.eq("referral_code"'));
    assert.match(lookup, /createAdminClient\(\)\s*\.from\("user_subscriptions"\)/, "referrer lookup must not use the user's own client");
    assert.doesNotMatch(src, /SWEEP50/, "the single-use SWEEP50 promotion code is no longer used");
});

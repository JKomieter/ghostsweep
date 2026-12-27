// One person, one subscription: checkouts open in several tabs used to each be payable.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { subscriptionBlock, closeOlderCheckouts, otherSubscriptionPaidUntil } = await import("../lib/checkout-guard.ts");

/** Stripe, in memory: open checkouts and subscriptions of one customer. */
function fakeStripe({ statuses = [], open = [], paid = [] } = {}) {
    const sessions = [...open];
    return {
        sessions,
        subscriptions: { list: async () => ({ data: statuses.map((status) => ({ status })) }) },
        checkout: {
            sessions: {
                list: async () => ({ data: [...sessions] }),
                expire: async (id) => {
                    if (paid.includes(id)) throw new Error("This Session is complete");
                    const i = sessions.findIndex((s) => s.id === id);
                    if (i >= 0) sessions.splice(i, 1);
                },
            },
        },
    };
}

test("a subscription in Stripe blocks another, even before our own row knows", async () => {
    for (const status of ["active", "trialing"]) assert.match(await subscriptionBlock(fakeStripe({ statuses: [status] }), "c"), /already have an active/);
    for (const status of ["past_due", "unpaid"]) assert.match(await subscriptionBlock(fakeStripe({ statuses: [status] }), "c"), /payment failed/);
});

test("no subscription, or one never paid for, doesn't block buying", async () => {
    assert.equal(await subscriptionBlock(fakeStripe(), "c"), null);
    assert.equal(await subscriptionBlock(fakeStripe({ statuses: ["incomplete"] }), "c"), null);
});

test("only the newest checkout stays payable", async () => {
    const stripe = fakeStripe({ open: [{ id: "a", created: 1 }, { id: "b", created: 2 }, { id: "c", created: 3 }] });
    assert.equal(await closeOlderCheckouts(stripe, "c", { id: "c", created: 3 }), true);
    assert.deepEqual(stripe.sessions.map((s) => s.id), ["c"]);
});

test("two checkouts started in the same second leave exactly one", async () => {
    const a = { id: "a", created: 5 };
    const b = { id: "b", created: 5 };
    const stripe = fakeStripe({ open: [a, b] });
    await Promise.all([closeOlderCheckouts(stripe, "c", a), closeOlderCheckouts(stripe, "c", b)]);
    assert.deepEqual(stripe.sessions.map((s) => s.id), ["b"]);
});

test("says so when an older checkout can't be closed, because it was just paid", async () => {
    const stripe = fakeStripe({ open: [{ id: "a", created: 1 }, { id: "b", created: 2 }], paid: ["a"] });
    assert.equal(await closeOlderCheckouts(stripe, "c", { id: "b", created: 2 }), false);
});

test("checkout checks Stripe before creating a session and closes older ones after", () => {
    const src = readFileSync(new URL("../app/api/stripe/checkout_sessions/route.ts", import.meta.url), "utf8");
    const check = src.indexOf("await subscriptionBlock(");
    const create = src.indexOf("stripe.checkout.sessions.create(");
    const close = src.indexOf("await closeOlderCheckouts(");
    assert.ok(check > 0 && check < create && create < close);
});

const sub = (id, status, end) => ({ id, status, items: { data: [{ current_period_end: Date.parse(end) / 1000 }] } });
const withSubs = (...data) => ({ subscriptions: { list: async () => ({ data }) } });

test("ending a duplicate keeps the plan, on the remaining subscription's date", async () => {
    const stripe = withSubs(sub("old", "active", "2027-01-19T15:00:00Z"), sub("kept", "active", "2027-01-19T22:00:00Z"));
    assert.equal(await otherSubscriptionPaidUntil(stripe, "c", "old"), "2027-01-19T22:00:00.000Z");
    assert.equal(await otherSubscriptionPaidUntil(withSubs(sub("kept", "past_due", "2027-02-01T00:00:00Z")), "c", "old"), "2027-02-01T00:00:00.000Z");
});

test("ending the only subscription still downgrades", async () => {
    assert.equal(await otherSubscriptionPaidUntil(withSubs(), "c", "old"), null);
    assert.equal(await otherSubscriptionPaidUntil(withSubs(sub("old", "active", "2027-01-19T00:00:00Z")), "c", "old"), null);
    assert.equal(await otherSubscriptionPaidUntil(withSubs(sub("x", "incomplete", "2027-01-19T00:00:00Z"), sub("y", "unpaid", "2027-01-19T00:00:00Z")), "c", "old"), null);
});

test("the webhook looks for another subscription before downgrading", () => {
    const src = readFileSync(new URL("../app/api/webhooks/stripe/route.ts", import.meta.url), "utf8");
    const ended = src.slice(src.indexOf('case "customer.subscription.deleted"'));
    const look = ended.indexOf("await otherSubscriptionPaidUntil(");
    assert.ok(look > 0 && look < ended.indexOf("'downgrade-user-subscription'"));
});

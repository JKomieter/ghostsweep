// The send queue's pacing (spacing, daily cap) and each plan's deletion request allowance.
import { test } from "node:test";
import assert from "node:assert/strict";

const {
    scheduleSends,
    deletionAllowance,
    requestsLeft,
    allowanceLimit,
    allowanceSince,
    allowanceExceededMessage,
    monthStartUtc,
    nextMonthStartUtc,
    blocksNewRequest,
    SEND_SPACING_SECONDS,
    DAILY_SEND_CAP,
} = await import("../lib/deletion-send-policy.ts");
const { FREE_DELETION_REQUESTS_PER_MONTH, BUSTER_DELETION_REQUESTS } = await import("../lib/plans.ts");

const NOW = new Date("2026-12-17T10:00:00Z");
const gaps = (times) => times.slice(1).map((t, i) => (t.getTime() - times[i].getTime()) / 1000);

test("sends are spaced out, never all at once, starting now", () => {
    const times = scheduleSends(5, NOW);
    assert.equal(times.length, 5);
    assert.equal(times[0].toISOString(), NOW.toISOString());
    assert.deepEqual(gaps(times), [20, 20, 20, 20]);
    assert.equal(SEND_SPACING_SECONDS, 20); // 3 a minute
});

test("a second batch lines up behind the first", () => {
    const first = scheduleSends(3, NOW);
    const second = scheduleSends(2, new Date(NOW.getTime() + 5000), first);
    assert.equal(second[0].getTime(), first[2].getTime() + SEND_SPACING_SECONDS * 1000);
    assert.deepEqual(gaps(second), [20]);
});

test("an old booking doesn't hold up new sends", () => {
    const times = scheduleSends(1, NOW, [new Date("2026-12-17T08:00:00Z")]);
    assert.equal(times[0].toISOString(), NOW.toISOString());
});

test("no UTC day gets more than the daily cap: the rest move to the next day", () => {
    const times = scheduleSends(DAILY_SEND_CAP + 3, NOW);
    const today = times.filter((t) => t.toISOString().startsWith("2026-12-17"));
    const tomorrow = times.filter((t) => t.toISOString().startsWith("2026-12-18"));
    assert.equal(today.length, DAILY_SEND_CAP);
    assert.equal(tomorrow.length, 3);
    assert.equal(tomorrow[0].toISOString(), "2026-12-18T00:00:00.000Z");
});

test("the daily cap counts what's already booked today", () => {
    const booked = scheduleSends(DAILY_SEND_CAP - 1, new Date("2026-12-17T06:00:00Z"));
    const times = scheduleSends(2, NOW, booked);
    assert.equal(times[0].toISOString().slice(0, 10), "2026-12-17");
    assert.equal(times[1].toISOString(), "2026-12-18T00:00:00.000Z");
});

test("late in the day, sends that cross midnight still respect spacing", () => {
    const late = new Date("2026-12-17T23:59:50Z");
    const times = scheduleSends(2, late);
    assert.deepEqual(gaps(times), [20]);
});

test("free plan: 3 requests a month, counted from the 1st (UTC)", () => {
    const now = new Date("2026-12-17T12:00:00Z");
    const a = deletionAllowance("free", null, now);
    assert.equal(FREE_DELETION_REQUESTS_PER_MONTH, 3);
    assert.equal(a.kind, "monthly");
    assert.equal(allowanceLimit(a), 3);
    assert.equal(allowanceSince(a).toISOString(), "2026-12-01T00:00:00.000Z");
    assert.equal(a.resetsAt.toISOString(), "2027-01-01T00:00:00.000Z");
    assert.equal(requestsLeft(a, 0), 3);
    assert.equal(requestsLeft(a, 2), 1);
    assert.equal(requestsLeft(a, 5), 0);
});

test("Buster Pass: 10 requests counted from the purchase; passes bought before the limit stay unlimited", () => {
    const now = new Date("2026-12-17T12:00:00Z");
    const a = deletionAllowance("buster", { last_payment_at: "2026-12-10T09:00:00Z" }, now);
    assert.equal(BUSTER_DELETION_REQUESTS, 10);
    assert.equal(a.kind, "pass");
    assert.equal(allowanceLimit(a), 10);
    assert.equal(allowanceSince(a).toISOString(), "2026-12-10T09:00:00.000Z");
    assert.equal(requestsLeft(a, 4), 6);
    assert.equal(requestsLeft(a, 12), 0);
    // No payment date on record: everything counts
    assert.equal(allowanceSince(deletionAllowance("buster", null, now)).getTime(), 0);

    const grandfathered = deletionAllowance("buster", { last_payment_at: "2026-01-01T00:00:00Z", unlimited_deletion_requests: true }, now);
    assert.equal(grandfathered.kind, "unlimited");
    assert.equal(requestsLeft(grandfathered, 500), null);
});

test("Pro and Annual: unlimited", () => {
    const now = new Date("2026-12-17T12:00:00Z");
    for (const plan of ["pro", "sentinel"]) {
        const a = deletionAllowance(plan, null, now);
        assert.equal(a.kind, "unlimited");
        assert.equal(allowanceLimit(a), null);
        assert.equal(requestsLeft(a, 1000), null);
    }
});

test("over the allowance: the message says what's left and what Pro adds", () => {
    const now = new Date("2026-12-17T12:00:00Z");
    const free = deletionAllowance("free", null, now);
    assert.match(allowanceExceededMessage(free, 0), /used this month's 3 free deletion requests\. Pro sends as many/);
    assert.match(allowanceExceededMessage(free, 1), /you have 1 left\. Untick some accounts/);
    const pass = deletionAllowance("buster", { last_payment_at: "2026-12-10T00:00:00Z" }, now);
    assert.match(allowanceExceededMessage(pass, 0), /used the 10 deletion requests in your Buster Pass/);
    assert.match(allowanceExceededMessage(pass, 1), /has 1 deletion request left/);
});

test("the allowance resets on the 1st of each month (UTC)", () => {
    assert.equal(monthStartUtc(NOW).toISOString(), "2026-12-01T00:00:00.000Z");
    assert.equal(nextMonthStartUtc(NOW).toISOString(), "2027-01-01T00:00:00.000Z");
});

test("a queued, sent or finished request blocks another one for the same account", () => {
    for (const status of ["queued", "sent", "received", "needs_verification", "completed"]) {
        assert.equal(blocksNewRequest({ status, deletion_method: "email" }), true, status);
    }
    for (const status of ["failed", "refused", "no_reply", "expired", "drafted"]) {
        assert.equal(blocksNewRequest({ status, deletion_method: "email" }), false, status);
    }
    assert.equal(blocksNewRequest({ status: "in_progress", deletion_method: "email" }), true);
    assert.equal(blocksNewRequest({ status: "in_progress", deletion_method: "link" }), false);
    assert.equal(blocksNewRequest(null), false);
});

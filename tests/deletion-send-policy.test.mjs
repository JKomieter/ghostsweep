// The send queue's pacing (spacing, daily cap) and the free plan's monthly allowance.
import { test } from "node:test";
import assert from "node:assert/strict";

const {
    scheduleSends,
    freeRequestsLeft,
    monthlyLimit,
    monthStartUtc,
    nextMonthStartUtc,
    blocksNewRequest,
    SEND_SPACING_SECONDS,
    DAILY_SEND_CAP,
} = await import("../lib/deletion-send-policy.ts");
const { FREE_DELETION_REQUESTS_PER_MONTH } = await import("../lib/plans.ts");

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

test("free plan: 3 requests a month; paid plans: unlimited", () => {
    assert.equal(FREE_DELETION_REQUESTS_PER_MONTH, 3);
    assert.equal(freeRequestsLeft(false, 0), 3);
    assert.equal(freeRequestsLeft(false, 2), 1);
    assert.equal(freeRequestsLeft(false, 5), 0);
    assert.equal(freeRequestsLeft(true, 99), null);
    assert.equal(monthlyLimit(false), 3);
    assert.equal(monthlyLimit(true), null);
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

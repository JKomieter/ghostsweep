// Value Recovery (beta bug list item 4): the headline is the sum of the recoverable items, a code a
// later email shows was used leaves the total, and codes are masked until tapped.
import { test } from "node:test";
import assert from "node:assert/strict";

const { claimableCents, possibleCents, isCounted, isPossible, isDetectedUsed, maskSecret } = await import("../lib/found-values.ts");

const row = (o) => ({ type: "gift_card", amount: 1000, status: "active", risk_level: "safe", confidence: "high", expiry_state: "unknown", merged_into: null, user_label: null, ...o });

const rows = [
    row({ amount: 20000 }), // Verizon $200
    row({ amount: 2550, type: "refund" }),
    row({ amount: 1234, confidence: "medium" }), // possible, not in the headline
    row({ amount: 999, user_label: "already_used" }),
    row({ amount: 5000, merged_into: "x" }), // a repeat reminder
    row({ amount: 700, expiry_state: "expired" }),
    row({ amount: 4000, risk_level: "high_risk" }),
];

test("the headline total is exactly the sum of the recoverable list", () => {
    const recoverable = rows.filter(isCounted);
    assert.equal(claimableCents(rows), recoverable.reduce((s, r) => s + r.amount, 0));
    assert.equal(claimableCents(rows), 22550);
    // and "possible" is separate: nothing is in both
    assert.ok(!rows.some((r) => isCounted(r) && isPossible(r)));
    assert.equal(possibleCents(rows), 1234);
});

test("a card a later email shows was redeemed leaves the total, and the user can put it back", () => {
    const used = row({ amount: 20000, used_detected_at: "2026-12-18T00:00:00Z" });
    assert.equal(isDetectedUsed(used), true);
    assert.equal(isCounted(used), false);
    assert.equal(isPossible(used), false);
    assert.equal(claimableCents([used]), 0);
    const putBack = { ...used, user_label: "correct" };
    assert.equal(isDetectedUsed(putBack), false);
    assert.equal(isCounted(putBack), true);
});

test("'Already used' drops an item from the total", () => {
    assert.equal(claimableCents([row({ amount: 20000, user_label: "already_used" })]), 0);
});

test("codes show only their last 4 characters until revealed", () => {
    assert.equal(maskSecret("6006 4912 3456 7890"), "•••• 7890");
    assert.equal(maskSecret("X7K2-PQ9M-44RT"), "•••• 44RT");
    assert.equal(maskSecret("1234"), "••••");
    assert.ok(!maskSecret("6006491234567890").includes("6006"));
});

test("a refund over 90 days old isn't 'possible': it has already landed", async () => {
    const { isPossible } = await import("../lib/found-values.ts");
    const old = { type: "refund", amount: 5000, status: "active", risk_level: "safe", confidence: "high", expiry_state: "likely_expired" };
    assert.equal(isPossible(old), false);
    assert.equal(isPossible({ ...old, type: "gift_card" }), true);
});

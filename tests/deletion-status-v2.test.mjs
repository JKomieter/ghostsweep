// Deletion request status changes (v2): the outcomes a user can set, Undo, and how each status reads.
import { test } from "node:test";
import assert from "node:assert/strict";

const { availableOutcomes, applyOutcome, undoOutcome } = await import("../lib/deletion-outcome.ts");
const { needsAttention, followUpDue, statusMeta, nextStep, daysWaiting } = await import("../lib/deletion-status.ts");

const NOW = new Date("2026-12-17T12:00:00Z");
const row = (over = {}) => ({ status: "received", previous_status: null, completed_at: null, ...over });
const req = (over = {}) => ({
    status: "sent",
    deletion_method: "email",
    sent_at: "2026-11-01T00:00:00Z",
    follow_up_count: 0,
    next_follow_up_at: null,
    last_reply_category: null,
    flow_version: 2,
    follow_up_due_at: "2026-12-01T00:00:00Z",
    ...over,
});

test("outcomes are offered only once a request went out", () => {
    assert.deepEqual(availableOutcomes("queued"), []);
    assert.deepEqual(availableOutcomes("completed"), []);
    assert.deepEqual(availableOutcomes("received").sort(), ["deleted", "needs_verification", "refused"]);
    assert.deepEqual(availableOutcomes("needs_verification").sort(), ["deleted", "refused"]);
    assert.deepEqual(availableOutcomes("refused").sort(), ["deleted", "needs_verification"]);
    assert.deepEqual(availableOutcomes("failed"), ["deleted"]);
    assert.deepEqual(availableOutcomes("no_reply").sort(), ["deleted", "needs_verification", "refused"]);
});

test("\"Deleted\" completes the request, marks the account deleted, and clears the reply snippet", () => {
    const change = applyOutcome(row(), "deleted", NOW);
    assert.equal(change.update.status, "completed");
    assert.equal(change.update.previous_status, "received");
    assert.equal(change.update.completed_at, NOW.toISOString());
    assert.equal(change.update.last_reply_snippet, null);
    assert.equal(change.accountStatus, "deleted");
});

test("\"They need me to verify\" and \"Refused\" keep the account and remember where it was", () => {
    const verify = applyOutcome(row({ status: "sent" }), "needs_verification", NOW);
    assert.equal(verify.update.status, "needs_verification");
    assert.equal(verify.update.previous_status, "sent");
    assert.equal(verify.accountStatus, null);
    const refused = applyOutcome(row(), "refused", NOW);
    assert.equal(refused.update.status, "refused");
    assert.equal(refused.update.completed_at, null);
});

test("outcomes that don't apply are refused with a reason", () => {
    assert.match(applyOutcome(row({ status: "queued" }), "deleted", NOW).error, /hasn't been sent/);
    assert.ok(applyOutcome(row({ status: "refused" }), "refused", NOW).error);
    assert.ok(applyOutcome(row({ status: "completed" }), "deleted", NOW).error);
});

test("Undo goes back to the status before, and restores the account", () => {
    const undoDeleted = undoOutcome(row({ status: "completed", previous_status: "received", completed_at: NOW.toISOString() }), NOW);
    assert.equal(undoDeleted.update.status, "received");
    assert.equal(undoDeleted.update.previous_status, null);
    assert.equal(undoDeleted.update.completed_at, null);
    assert.equal(undoDeleted.accountStatus, "active");

    const undoRefused = undoOutcome(row({ status: "refused", previous_status: "sent" }), NOW);
    assert.equal(undoRefused.update.status, "sent");
    assert.equal(undoRefused.accountStatus, null);

    assert.match(undoOutcome(row(), NOW).error, /nothing to undo/);
});

test("v2 labels: Sent reads \"Waiting\", a reply reads \"Reply received\"; v1 rows keep theirs", () => {
    assert.equal(statusMeta({ status: "queued", flow_version: 2 }).label, "Sending soon");
    assert.equal(statusMeta({ status: "sent", flow_version: 2 }).label, "Waiting");
    assert.equal(statusMeta({ status: "received", flow_version: 2 }).label, "Reply received");
    assert.equal(statusMeta({ status: "completed", flow_version: 2 }).label, "Deleted");
    assert.equal(statusMeta({ status: "refused", flow_version: 2 }).label, "Refused");
    assert.equal(statusMeta({ status: "no_reply", flow_version: 2 }).label, "No reply");
    assert.equal(statusMeta({ status: "sent", flow_version: 1 }).label, "Waiting for reply");
});

test("a follow-up is due only for a v2 request with no reply, no follow-up yet, past its date", () => {
    assert.equal(followUpDue(req(), NOW), true);
    assert.equal(followUpDue(req({ follow_up_due_at: "2027-01-01T00:00:00Z" }), NOW), false);
    assert.equal(followUpDue(req({ follow_up_count: 1 }), NOW), false);
    assert.equal(followUpDue(req({ status: "received" }), NOW), false);
    assert.equal(followUpDue(req({ flow_version: 1 }), NOW), false);
});

test("v2 requests that need the user: a reply, a due follow-up, no reply, a failed send", () => {
    assert.equal(needsAttention(req({ status: "received" })), true);
    assert.equal(needsAttention(req({ status: "no_reply" })), true);
    assert.equal(needsAttention(req({ status: "failed" })), true);
    assert.equal(needsAttention(req({ follow_up_due_at: "2099-01-01T00:00:00Z" })), false);
    assert.equal(needsAttention(req({ status: "completed" })), false);
});

test("next steps say who does what", () => {
    assert.match(nextStep(req({ status: "queued", scheduled_send_at: null }), "Acme"), /Acme does the deletion/);
    assert.match(nextStep(req({ status: "received" }), "Acme"), /tell us what happened/);
    assert.match(nextStep(req({ status: "no_reply" }), "Acme"), /didn't reply/);
    assert.match(nextStep(req({ status: "failed", send_error: "Reconnect x" }), "Acme"), /Reconnect x/);
    assert.equal(daysWaiting({ sent_at: "2026-12-07T12:00:00Z" }, NOW), 10);
    assert.equal(daysWaiting({ sent_at: null }, NOW), null);
});

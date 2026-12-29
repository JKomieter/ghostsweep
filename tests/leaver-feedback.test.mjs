// Fixes from the reasons people gave for deleting their accounts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { DELETE_REASONS, deleteConfirmHint, deleteReasonQuestion, deleteReasonText } = await import("../lib/delete-reasons.ts");
const dashboard = (path) => readFileSync(new URL(`../app/(protected)/dashboard/${path}`, import.meta.url), "utf8");

test("a finished scan refreshes the totals and the cleanup plan", () => {
    const src = dashboard("_components/dashboard_page_title.tsx");
    const start = src.indexOf('latestSweep.status === "completed"');
    const handler = src.slice(start, src.indexOf("toast.success", start));
    assert.match(handler, /queryKey: \["dashboard-overview"\]/);
    assert.match(handler, /queryKey: PROGRESS_QUERY_KEY/);
});

test("what to do next comes before the totals", () => {
    const src = dashboard("page.tsx");
    assert.ok(src.indexOf("<NextStepPlan />") < src.indexOf("<SummaryCards />"));
});

test("the follow-up is optional and saved with the reason", () => {
    assert.equal(deleteReasonText("not_useful", ""), "GhostSweep didn't find anything useful");
    assert.equal(deleteReasonText("not_useful", " old forums "), "GhostSweep didn't find anything useful: old forums");
    assert.equal(deleteReasonText("other_tool", "Tool X"), "I'm switching to another service: Tool X");
    assert.equal(deleteReasonText("done", "ignored: no question was asked"), "I got what I needed");
    assert.equal(deleteReasonText("other", " "), "Other");
    assert.equal(deleteReasonText(null, ""), null);
    assert.equal(deleteReasonText("nope", "x"), null);
});

test("only the vague reasons ask a follow-up", () => {
    assert.deepEqual(DELETE_REASONS.filter((r) => deleteReasonQuestion(r.id)).map((r) => r.id), ["not_useful", "other_tool", "other"]);
    assert.equal(deleteReasonQuestion(null), null);
});

test("a capital letter or a space from a phone keyboard doesn't block deleting", () => {
    for (const typed of ["me@example.com", "Me@example.com", " me@example.com ", "ME@EXAMPLE.COM"]) assert.equal(deleteConfirmHint(typed, "me@example.com"), null, typed);
    assert.match(deleteConfirmHint("", "me@example.com"), /Type your email/);
    assert.match(deleteConfirmHint("me@example.co", "me@example.com"), /doesn't match me@example\.com/);
    // Never on before the account email has loaded
    assert.notEqual(deleteConfirmHint("", ""), null);
});

test("an account can be deleted without giving a reason", () => {
    const route = readFileSync(new URL("../app/api/account/delete/route.ts", import.meta.url), "utf8");
    assert.doesNotMatch(route, /if \(!reason\)/);
    assert.match(dashboard("settings/page.tsx"), /disabled=\{deleteHint !== null \|\| deleteAccountMutation\.isPending\}/);
});

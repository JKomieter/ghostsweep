// A customer whose Google account used a Yahoo address was told "Gmail connected", then "try again, or
// reconnect" after every scan, and paid for a scan that could never run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { hasGmailInbox } = await import("../utils/google-oauth.ts");
const { isMissingReadPermission, isNoInboxError } = await import("../lib/connect-inbox.ts");
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

async function check(answer, token = "t") {
    const real = globalThis.fetch;
    globalThis.fetch = async () => answer();
    try { return await hasGmailInbox(token); } finally { globalThis.fetch = real; }
}
const error = (status, message, reason) => () => new Response(JSON.stringify({ error: { code: status, message, errors: [{ message, reason }] } }), { status });

test("only Google saying there's no mail service counts as no inbox", async () => {
    assert.equal(await check(error(400, "Mail service not enabled", "failedPrecondition")), false);
    assert.equal(await check(() => new Response(JSON.stringify({ emailAddress: "a@example.com" }))), true);
    // Someone with a real inbox must still be able to connect when the check itself fails
    assert.equal(await check(error(500, "Backend Error", "backendError")), true);
    assert.equal(await check(error(400, "Precondition check failed.", "failedPrecondition")), true);
    assert.equal(await check(() => { throw new Error("timed out"); }), true);
    assert.equal(await hasGmailInbox(null), true);
});

test("an account without an inbox is never saved as connected", () => {
    const src = read("app/api/google/oauth/callback/route.ts");
    const guard = src.indexOf("!(await hasGmailInbox(tokens.access_token))");
    assert.ok(guard > 0);
    assert.match(src.slice(guard, guard + 200), /connectInboxUrl\("gmail", "no_inbox"\)/);
    for (const write of [".insert(", ".update("]) assert.ok(src.indexOf(write) > guard, `${write} comes after the check`);
});

test("choosing another account asks Google for its account list", () => {
    assert.match(read("app/(protected)/dashboard/connect/no-gmail-inbox.tsx"), /connectInboxUrl\("gmail"\)\}&choose=1/);
    assert.match(read("app/(protected)/dashboard/connect/page.tsx"), /choose === "1" \? `\$\{startUrl\}\?choose=1`/);
    assert.match(read("app/api/google/oauth/start/route.ts"), /"choose"\) === "1" \? "select_account consent" : "consent"/);
});

test("the scanner's message is recognised and doesn't ask for a reconnect", () => {
    // Same words as ghostsweep-api src/error-handler.ts
    const message = "This Google account has no Gmail inbox, so there's nothing to scan. Connect a Gmail or Outlook inbox instead.";
    assert.equal(isNoInboxError(message), true);
    assert.equal(isMissingReadPermission(message), false);
    assert.doesNotMatch(message, /token|expired|revoked|oauth|reconnect|permission/i);
    assert.equal(isNoInboxError(null), false);
});

test("the vote is counted without anything personal", () => {
    const events = read("app/(protected)/dashboard/connect/no-gmail-inbox.tsx").match(/trackFunnel\(\{[^}]*\{[^}]*\}/g);
    assert.ok(events.length >= 3);
    for (const e of events) assert.doesNotMatch(e, /email|user|address/i);
});

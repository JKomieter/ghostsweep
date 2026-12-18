// Breaches on every screen (lib/breaches.ts): a failed or missing breach check never shows as 0, and
// only breaches tied to the user's own accounts count, once per breach.
import { test } from "node:test";
import assert from "node:assert/strict";

const { breachCheckStatus, breachCountLabel, countBreaches, ownedBreachLinks, breachedServiceIds } = await import("../lib/breaches.ts");

const inbox = (o) => ({ email: "me@gmail.com", last_breach_check_at: null, breach_check_error: null, breach_check_failed_at: null, ...o });

test("a check that failed after its last success is 'failed'", () => {
    const s = breachCheckStatus([
        inbox({ last_breach_check_at: "2026-12-01T00:00:00Z", breach_check_error: "http_503", breach_check_failed_at: "2026-12-10T00:00:00Z" }),
    ]);
    assert.equal(s.state, "failed");
    assert.deepEqual(s.failedInboxes, ["me@gmail.com"]);
});

test("a success after an old failure is 'ok'", () => {
    const s = breachCheckStatus([
        inbox({ last_breach_check_at: "2026-12-10T00:00:00Z", breach_check_error: null, breach_check_failed_at: null }),
    ]);
    assert.equal(s.state, "ok");
    assert.equal(s.checkedAt, "2026-12-10T00:00:00Z");
});

test("never checked, or no inbox, is 'not_checked'", () => {
    assert.equal(breachCheckStatus([]).state, "not_checked");
    assert.equal(breachCheckStatus([inbox({})]).state, "not_checked");
    // One checked, one never checked: still not fully checked
    assert.equal(breachCheckStatus([inbox({ last_breach_check_at: "2026-12-10T00:00:00Z" }), inbox({ email: "b@outlook.com" })]).state, "not_checked");
});

test("the count label never says 0 for a check that failed or never ran", () => {
    const failed = breachCheckStatus([inbox({ breach_check_error: "bad_key", breach_check_failed_at: "2026-12-10T00:00:00Z" })]);
    assert.equal(breachCountLabel(0, failed), "Couldn't check");
    assert.equal(breachCountLabel(0, breachCheckStatus([])), "Not checked yet");
    assert.equal(breachCountLabel(0, breachCheckStatus([inbox({ last_breach_check_at: "2026-12-10T00:00:00Z" })])), "0");
    assert.equal(breachCountLabel(3, failed), "3");
});

test("only links to the user's own accounts count, once per breach", () => {
    const links = [
        { breach_id: "ryanair-2024", service_id: "ryanair" },
        { breach_id: "gemini-2022", service_id: "gemini" },
        // The same breach on a second account at that company
        { breach_id: "gemini-2022", service_id: "gemini-eu" },
        // Linked by the old scan to a service this user doesn't have
        { breach_id: "spotify-2020", service_id: "spotify" },
    ];
    const mine = ownedBreachLinks(links, new Set(["ryanair", "gemini", "gemini-eu"]));
    assert.equal(mine.length, 3);
    assert.equal(countBreaches(mine), 2);
    assert.deepEqual([...breachedServiceIds(mine)].sort(), ["gemini", "gemini-eu", "ryanair"]);
});

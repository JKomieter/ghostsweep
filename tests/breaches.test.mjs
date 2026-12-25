// Breaches on every screen (lib/breaches.ts): a failed or missing breach check never shows as 0, and
// only breaches tied to the user's own accounts count, once per breach.
import { test } from "node:test";
import assert from "node:assert/strict";

const { breachCheckStatus, breachCountLabel, countBreaches, ownedBreachLinks, breachedServiceIds, allBreachCount } = await import("../lib/breaches.ts");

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

// An address HIBP lists in 5 breaches, only one of which matched an account found in the inbox, showed
// "1": the count only covered breaches linked to an account.
test("the breach count covers every breach HIBP lists, account found or not", () => {
    const links = [{ breach_id: "hottopic" }];
    const inbox = ["verifications", "nitro", "gravatar", "rivercity"].map((id) => ({ breach: { id } }));
    assert.equal(allBreachCount(links, inbox), 5);
});

test("a breach is counted once, however many accounts or addresses it touches", () => {
    const links = [{ breach_id: "a" }, { breach_id: "a" }, { breach_id: "b" }];
    const inbox = [{ breach: { id: "b" } }, { breach: { id: "c" } }, { breach: { id: "c" } }, { breach: null }];
    assert.equal(allBreachCount(links, inbox), 3);
    assert.equal(allBreachCount([], []), 0);
});

test("an unknown count says so instead of showing a smaller number", () => {
    assert.equal(breachCountLabel(null, breachCheckStatus([inbox({ last_breach_check_at: "2026-12-10T00:00:00Z" })])), "Couldn't load");
});

test("the breaches API total uses every breach, and is unknown when inbox breaches fail", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../app/api/user_breaches/route.ts", import.meta.url), "utf8");
    assert.match(src, /total: inboxBreachesError \? null : allBreachCount\(result\.links, inboxBreaches\)/);
});

test("the breaches page doesn't say 'no breaches' when only unmatched breaches exist", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../app/(protected)/dashboard/_components/breaches_table.tsx", import.meta.url), "utf8");
    assert.match(src, /inboxBreaches\.length > 0\s*\?[^:]*\?\s*"None of your breaches matched an account we found/);
});

// The shared table holds hundreds of copies of breaches with no website, and each was counted
test("copies of the same breach count and show once", async () => {
    const { inboxOnlyBreaches } = await import("../lib/breaches.ts");
    const row = (id, name) => ({ id: `row-${id}`, email: "me@gmail.com", breach_id: id, breach: { id, name, domain: null, breach_date: "2025-04-11" } });
    const rows = [row("1", "ComboList"), row("2", "ComboList"), row("3", "ComboList"), row("4", "Logs"), row("5", "Linked")];
    const shown = inboxOnlyBreaches(rows, new Set(["name:Linked"]), new Set(["me@gmail.com"]), () => false);
    assert.deepEqual(shown.map((b) => b.breach.name).sort(), ["ComboList", "Logs"]);
    const links = [{ breach_id: "5", breach: { name: "Linked" } }, { breach_id: "6", breach: { name: "Linked" } }];
    assert.equal(countBreaches(links), 1);
    assert.equal(allBreachCount(links, rows.map((r) => ({ breach: r.breach }))), 3);
});

test("the sign-up address shows without a connected inbox, other old addresses don't", async () => {
    const { inboxOnlyBreaches } = await import("../lib/breaches.ts");
    const rows = ["me@x.com", "old@x.com"].map((email, i) => ({ id: `r${i}`, email, breach_id: `b${i}`, breach: { id: `b${i}`, name: `B${i}`, domain: null, breach_date: null } }));
    const shown = inboxOnlyBreaches(rows, new Set(), new Set(), () => false, "Me@x.com");
    assert.deepEqual(shown.map((b) => [b.email, b.connected]), [["me@x.com", false]]);
});

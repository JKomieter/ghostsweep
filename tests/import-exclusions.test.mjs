// Beta retest items 5, 6, 8 and 9: imported accounts get safe defaults, "Not mine" and "This is my
// site" are remembered, and breaches for a connected email show even without a matching account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { importDefaults, parseImportChoice } = await import("../lib/import-defaults.ts");
const { normalizeDomain, isExcluded } = await import("../lib/excluded-domains.ts");
const { inboxOnlyBreaches } = await import("../lib/breaches.ts");

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("protected imports start as Keep with a category, ordinary ones don't", () => {
    for (const domain of ["irs.gov", "studentaid.gov"]) {
        const d = importDefaults({ domain });
        assert.equal(d.keep, true, domain);
        assert.equal(d.reason, "government", domain);
        assert.equal(d.category, "Government & Identity", domain);
    }
    assert.equal(importDefaults({ domain: "x", category: "Financial & Payments" }).keep, true);
    const plain = importDefaults({ domain: "some-forum-site.com" });
    assert.deepEqual(plain, { keep: false, reason: null, category: null });
});

test("only keep and not_mine are accepted as review choices", () => {
    assert.equal(parseImportChoice("keep"), "keep");
    assert.equal(parseImportChoice("not_mine"), "not_mine");
    assert.equal(parseImportChoice("delete"), null);
    assert.equal(parseImportChoice(undefined), null);
});

test("an excluded domain also hides its subdomains, not lookalikes", () => {
    const ex = new Set([normalizeDomain("WWW.MySite.com")]);
    assert.equal(isExcluded("mysite.com", ex), true);
    assert.equal(isExcluded("shop.mysite.com", ex), true);
    assert.equal(isExcluded("notmysite.com", ex), false);
    assert.equal(isExcluded(null, ex), false);
});

test("the import route remembers not-mine, skips excluded domains and defaults protected ones to Keep", () => {
    const route = src("app/api/password_import/route.ts");
    assert.match(route, /user_excluded_domains/);
    assert.match(route, /isExcluded\(/);
    assert.match(route, /importDefaults\(/);
    assert.doesNotMatch(route, /is_whitelisted:\s*false/);
});

test("the account page and the list use the same risk model", () => {
    const route = src("app/api/dashboard/accounts/[id]/route.ts");
    assert.match(route, /accountRisk\(/);
});

test("breaches for a connected inbox show once, unless already linked to an account or hidden", () => {
    const breach = (id, domain, date) => ({ id, name: id, domain, breach_date: date });
    const rows = [
        { id: "1", email: "Me@Gmail.com", breach_id: "a", breach: breach("a", "a.com", "2020-01-01") },
        { id: "2", email: "me@gmail.com", breach_id: "a", breach: breach("a", "a.com", "2020-01-01") },
        { id: "3", email: "me@gmail.com", breach_id: "b", breach: breach("b", "b.com", "2022-01-01") },
        { id: "4", email: "me@gmail.com", breach_id: "c", breach: breach("c", "c.com", "2021-01-01") },
        { id: "5", email: "me@gmail.com", breach_id: "d", breach: [breach("d", "mysite.com", "2023-01-01")] },
        { id: "6", email: "old@gmail.com", breach_id: "e", breach: breach("e", "e.com", "2023-01-01") },
    ];
    const out = inboxOnlyBreaches(rows, new Set(["name:c"]), new Set(["me@gmail.com"]), (d) => d === "mysite.com");
    assert.deepEqual(out.map((b) => b.breach.id), ["b", "a"]);
    assert.equal(out[1].email, "me@gmail.com");
});

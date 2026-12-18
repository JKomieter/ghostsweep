// Risk ranking and the Privacy Score (beta bug list item 6): "riskiest" isn't just "oldest", every
// account says why it's risky, and the score moves with the user's accounts (it was stuck at 75).
import { test } from "node:test";
import assert from "node:assert/strict";

const { accountRisk, compareAccountRisk, privacyScore, scoredAccount, breachesByService, riskInputOf } = await import("../lib/risk-score.ts");

const NOW = new Date("2026-12-18T00:00:00Z");
const yearsAgo = (n) => new Date(NOW.getTime() - n * 365.25 * 86400000).toISOString();
const acct = (o) => ({ category: "Other", domain: "example.com", first_seen_at: yearsAgo(1), last_seen_at: yearsAgo(0.1), breaches: [], ...o });

test("a breached account outranks an older unbreached one (riskiest isn't just oldest)", () => {
    const oldForum = { id: "old", ...acct({ first_seen_at: yearsAgo(14), last_seen_at: yearsAgo(10) }) };
    const breached = { id: "ryanair", ...acct({ category: "Travel & Transportation", breaches: [{ name: "Ryanair", breach_date: "2018-08-01", data_classes: ["Email addresses", "Passwords"] }] }) };
    const items = [oldForum, breached].map((a) => ({ ...a, risk: accountRisk(a, NOW) }));
    items.sort(compareAccountRisk);
    assert.equal(items[0].id, "ryanair");
});

test("sensitive data outranks age: an unused bank beats an older unused game account", () => {
    const bank = accountRisk(acct({ category: "Financial & Payments", first_seen_at: yearsAgo(4), last_seen_at: yearsAgo(2) }), NOW);
    const game = accountRisk(acct({ category: "Gaming", first_seen_at: yearsAgo(12), last_seen_at: yearsAgo(2) }), NOW);
    assert.ok(bank.score > game.score, `${bank.score} > ${game.score}`);
});

test("age alone moves the score only a little", () => {
    const young = accountRisk(acct({ first_seen_at: yearsAgo(1) }), NOW);
    const old = accountRisk(acct({ first_seen_at: yearsAgo(20) }), NOW);
    assert.ok(old.score - young.score <= 5);
});

test("each account says why it's risky", () => {
    const r = accountRisk(acct({
        category: "Financial & Payments",
        last_seen_at: yearsAgo(3.2),
        breaches: [{ name: "Gemini", breach_date: "2022-12-01", data_classes: ["Email addresses", "Phone numbers"] }],
    }), NOW);
    assert.equal(r.level, "high");
    assert.match(r.reasons[0], /Gemini breach \(2022\)/);
    assert.ok(r.reasons.some((x) => /financial data/.test(x)));
    assert.ok(r.reasons.some((x) => /Not used in 3 years/.test(x)));
});

test("the Privacy Score isn't stuck: it moves with breaches and deletions, and explains itself", () => {
    // The tester: ~300 accounts, 0 breaches found. The old score sat at 75 for anyone with 100+ accounts.
    const many = (n, o) => Array.from({ length: n }, () => scoredAccount(acct(o), NOW));
    const base = [...many(200, {}), ...many(80, { last_seen_at: yearsAgo(2) }), ...many(10, { category: "Financial & Payments", last_seen_at: yearsAgo(2) })];
    const before = privacyScore(base);
    const breached = privacyScore([...base, ...many(3, { breaches: [{ name: "X", data_classes: ["Passwords"] }] })]);
    const cleaned = privacyScore(base.filter((a) => !(a.unused)));
    assert.notEqual(before.score, 75);
    assert.ok(breached.score < before.score, "a breach lowers it");
    assert.ok(cleaned.score > before.score, "deleting unused accounts raises it");
    assert.equal(before.score, Math.round(100 - before.factors.reduce((s, f) => s + f.lost, 0)));
    for (const f of before.factors) {
        assert.ok(f.lost <= f.max);
        assert.ok(f.howToRaise.length > 0);
    }
});

test("breaches attach to the right account once each", () => {
    const links = [
        { service_id: "s1", breach_id: "b1", breach: { name: "Gemini", data_classes: [] } },
        { service_id: "s1", breach_id: "b1", breach: { name: "Gemini", data_classes: [] } }, // two inboxes, same breach
        { service_id: "s2", breach_id: "b2", breach: null },
    ];
    const map = breachesByService(links);
    assert.equal(map.get("s1").length, 1);
    assert.equal(map.has("s2"), false);
    assert.equal(riskInputOf({ service_id: "s1" }, [{ category: "Financial & Payments", domain: "gemini.com" }], map).breaches.length, 1);
});

test("the score responds to each deletion, and says so truthfully", () => {
    // The tester's shape: 586 accounts, 102 unused sensitive, 238 other unused
    const many = (n, o) => Array.from({ length: n }, () => scoredAccount(acct(o), NOW));
    const sensitive = { category: "Financial & Payments", last_seen_at: yearsAgo(3) };
    const base = [...many(246, {}), ...many(238, { last_seen_at: yearsAgo(2) }), ...many(102, sensitive)];
    const s0 = privacyScore(base);
    const sensitiveLost = (s) => s.factors.find((f) => f.key === "sensitive_unused").lost;
    const after = privacyScore([...many(246, {}), ...many(238, { last_seen_at: yearsAgo(2) }), ...many(98, sensitive)]);
    assert.ok(sensitiveLost(after) < sensitiveLost(s0), "deleting 4 sensitive accounts takes off less");
    assert.ok(privacyScore(base.slice(0, 466)).score > s0.score, "deleting 120 accounts raises the score");
    assert.match(s0.factors.find((f) => f.key === "sensitive_unused").howToRaise, /Each one wins back 0.25 points/);
    // Past a factor's limit the text says how many more before it moves, instead of a promise it can't keep
    const capped = privacyScore(many(200, sensitive));
    assert.match(capped.factors.find((f) => f.key === "sensitive_unused").howToRaise, /at its limit: after 80 more/);
});

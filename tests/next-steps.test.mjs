// The dashboard's next-step plan (lib/next-steps): risky accounts a few at a time, a visible sense of
// progress, the same free preview as the Accounts page, and only one upgrade offer at a time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { nextSteps, freePreviewIds, scoreGain, pointsWonBack, planMakesUpgradeOffer, PLAN_STEP_SIZE } = await import("../lib/next-steps.ts");
const { scoredAccount, privacyScore } = await import("../lib/risk-score.ts");

const NOW = new Date("2026-12-19T00:00:00Z");
const yearsAgo = (n) => new Date(NOW.getTime() - n * 365.25 * 86400000).toISOString();
const breach = { name: "Acme", breach_date: "2024-01-01", data_classes: ["Email addresses", "Passwords"] };

/** An account with a real risk score; i sets how risky (higher = more breaches = riskier) */
function account(id, { breaches = 1, unusedYears = 2, category = "Other", closed = false, kept = false } = {}) {
    const input = {
        category,
        domain: `${id}.com`,
        first_seen_at: yearsAgo(unusedYears + 1),
        last_seen_at: yearsAgo(unusedYears),
        breaches: Array.from({ length: breaches }, () => breach),
    };
    const scored = scoredAccount(input, NOW);
    return { id, last_seen_at: input.last_seen_at, risk: scored.risk, scored, closed, kept };
}

const twelveRisky = () => Array.from({ length: 12 }, (_, i) => account(`a${String(i).padStart(2, "0")}`, { breaches: 1 + (i % 3) }));

test("the plan is the risky accounts, riskiest first, in steps of five", () => {
    const plan = nextSteps([...twelveRisky(), account("low", { breaches: 0, unusedYears: 0 })]);
    assert.equal(PLAN_STEP_SIZE, 5);
    assert.equal(plan.total, 12, "low-risk accounts aren't in the plan");
    assert.equal(plan.steps, 3);
    assert.equal(plan.step, 1);
    assert.equal(plan.batch.length, 5);
    const scores = plan.batch.map((a) => a.risk.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
});

test("handled accounts stay in their step with a tick, and the plan moves on once a step is done", () => {
    const accounts = twelveRisky();
    const first = nextSteps(accounts).batch.map((a) => a.id);

    // Two done: still step 1, and the two are still shown (that's the progress the user sees)
    const partly = accounts.map((a) => (first.slice(0, 2).includes(a.id) ? { ...a, closed: true } : a));
    const p1 = nextSteps(partly);
    assert.equal(p1.step, 1);
    assert.equal(p1.handled, 2);
    assert.deepEqual(p1.batch.map((a) => a.id), first);

    // Keeping counts as handled too: the user made a decision
    const stepDone = accounts.map((a) => (first.includes(a.id) ? { ...a, kept: a.id === first[4], closed: a.id !== first[4] } : a));
    const p2 = nextSteps(stepDone);
    assert.equal(p2.step, 2);
    assert.equal(p2.handled, 5);
    assert.ok(p2.batch.every((a) => !first.includes(a.id)));
});

test("when every risky account is handled the plan is done and shows its last step", () => {
    const all = twelveRisky().map((a) => ({ ...a, closed: true }));
    const plan = nextSteps(all);
    assert.equal(plan.done, true);
    assert.equal(plan.step, 3);
    assert.equal(plan.handled, 12);
    assert.equal(plan.batch.length, 2);
});

test("no risky accounts: an empty plan, not a broken one", () => {
    const plan = nextSteps([account("fine", { breaches: 0, unusedYears: 0 })]);
    assert.deepEqual({ step: plan.step, steps: plan.steps, total: plan.total, done: plan.done, n: plan.batch.length }, { step: 0, steps: 0, total: 0, done: true, n: 0 });
});

test("free users plan over their fixed preview, which doesn't change when they act on accounts", () => {
    const accounts = twelveRisky();
    const preview = freePreviewIds(accounts, 4);
    const plan = nextSteps(accounts, { visibleIds: preview });
    assert.equal(plan.total, 4);
    assert.ok(plan.batch.every((a) => preview.has(a.id)));

    // Deleting or keeping preview accounts never pulls hidden ones into view
    const acted = accounts.map((a) => (preview.has(a.id) ? { ...a, closed: true } : a));
    assert.deepEqual([...freePreviewIds(acted, 4)].sort(), [...preview].sort());
    assert.equal(nextSteps(acted, { visibleIds: preview }).done, true);
});

test("each account says how many points deleting it wins back, and deletions add up", () => {
    // Three breached accounts: each deletion counts, and the gain is exactly the score's change
    const accounts = twelveRisky().slice(0, 3);
    const score = (list) => privacyScore(list.map((a) => a.scored)).score;
    const gain = scoreGain(accounts, accounts[0].id);
    assert.ok(gain >= 3, "deleting a breached account wins back real points");
    assert.equal(gain, score(accounts.slice(1)) - score(accounts));

    assert.equal(pointsWonBack(accounts), 0, "nothing deleted, nothing won back");
    const twoClosed = accounts.map((a, i) => (i < 2 ? { ...a, closed: true } : a));
    assert.equal(pointsWonBack(twoClosed), score(accounts.slice(2)) - score(accounts));
    assert.ok(pointsWonBack(twoClosed) > gain, "two deletions win back more than one");
});

test("once a factor is nearly maxed, one more deletion doesn't move the score, so no points are promised", () => {
    const accounts = twelveRisky(); // 12 breached: the breach factor is within a fraction of its max
    assert.equal(scoreGain(accounts, accounts[0].id), 0);
});

test("one upgrade offer at a time: the plan only makes its offer when a free preview is finished", () => {
    const base = { isFree: true, done: true, total: 4, lockedRisky: 20 };
    assert.equal(planMakesUpgradeOffer(base), true);
    assert.equal(planMakesUpgradeOffer({ ...base, isFree: false }), false, "paid users get no offer");
    assert.equal(planMakesUpgradeOffer({ ...base, done: false }), false, "not while there's free work left");
    assert.equal(planMakesUpgradeOffer({ ...base, lockedRisky: 0 }), false, "nothing hidden, nothing to sell");
    assert.equal(planMakesUpgradeOffer({ ...base, total: 0 }), false);
    assert.equal(planMakesUpgradeOffer(null), false);
});

test("the dashboard's offers are wired to the same rule, and the scan toast has no upgrade button", () => {
    const dir = new URL("../app/(protected)/dashboard/", import.meta.url);
    const teaser = readFileSync(new URL("_components/freemium_upgrade_teaser.tsx", dir), "utf8");
    const plan = readFileSync(new URL("_components/next_step_plan.tsx", dir), "utf8");
    const page = readFileSync(new URL("page.tsx", dir), "utf8");
    const title = readFileSync(new URL("_components/dashboard_page_title.tsx", dir), "utf8");
    assert.match(teaser, /planMakesUpgradeOffer\(progress\?\.plan\)/, "the teaser steps aside when the plan makes its offer");
    assert.match(plan, /planMakesUpgradeOffer\(plan\)/);
    assert.doesNotMatch(teaser, /TEASER_PLANS/, "one recommended plan, not three side by side");
    assert.doesNotMatch(page, /BusterPromoBanner|DashboardUrgencyPanel|DashboardUserServicesTable/);
    assert.doesNotMatch(title, /label: "Upgrade",\s*onClick: \(\) => \{\s*openPaywall\("generic"\);\s*\},\s*\} : undefined/);
});

test("the Accounts page and the plan pick the free preview with the same function", () => {
    const accountsRoute = readFileSync(new URL("../app/api/dashboard/accounts/route.ts", import.meta.url), "utf8");
    const progressRoute = readFileSync(new URL("../app/api/dashboard/progress/route.ts", import.meta.url), "utf8");
    assert.match(accountsRoute, /freePreviewIds\(/);
    assert.match(progressRoute, /freePreviewIds\(/);
    assert.doesNotMatch(accountsRoute, /pickPreviewIds\(/);
});

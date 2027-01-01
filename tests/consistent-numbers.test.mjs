// Numbers agree across the app (beta bug list item 2 and 3): the dashboard, Accounts, Settings and
// Subscriptions read the same functions, money stays in whole cents, and onboarding depends on whether
// a completed scan exists.
import { test } from "node:test";
import assert from "node:assert/strict";

const { monthlyCents, summarizeSubscriptions, subscriptionKey } = await import("../lib/subscriptions.ts");
const { formatSum } = await import("../lib/money.ts");
const { countUserServices, fetchAllRows } = await import("../lib/user-counts.ts");
const { pickPreviewIds, newestFirst } = await import("../lib/free-preview.ts");
const { showReadyToScan } = await import("../lib/onboarding.ts");

// --- Subscriptions -------------------------------------------------------------------------------

let n = 0;
const sub = (o) => ({
    currency: "USD",
    id: `s${++n}`,
    type: "subscription",
    status: "active",
    confidence: "high",
    merged_into: null,
    user_label: null,
    billing_frequency: "monthly",
    email_date: "2026-12-01T00:00:00Z",
    ...o,
});

// The beta tester's rows: these produced "$154.39666666666665" and a summary with an empty Active tab.
const testerRows = () => [
    sub({ service_name: "Grammarly", amount: 7200, billing_frequency: "annual" }),
    sub({ service_name: "Motley Fool", amount: 14900, billing_frequency: "annual" }),
    sub({ service_name: "Google AI Pro (5 TB) (", amount: 1999, email_date: "2026-11-01T00:00:00Z" }),
    sub({ service_name: "Google AI Pro (5 TB)", amount: 1999, email_date: "2026-12-01T00:00:00Z" }),
    sub({ service_name: "Claude", amount: 9600 }),
    sub({ service_name: "Pro", amount: 9600, confidence: "medium", billing_frequency: null }),
    ...["Prime Student", "Google One", "ChatGPT Plus", "Verizon Fios", "Grok", "SideQuest", "Horror Stories"].map(
        (name) => sub({ service_name: name, amount: 999, status: "expired", email_date: "2026-12-10T00:00:00Z" }),
    ),
];

test("monthly equivalents are whole cents", () => {
    assert.equal(monthlyCents(7200, "annual"), 600);
    assert.equal(monthlyCents(14900, "annual"), 1242); // 1241.67 rounded
    assert.equal(monthlyCents(1000, "weekly"), 4333);
    assert.equal(monthlyCents("1999", "monthly"), 1999);
    assert.equal(monthlyCents(null, "monthly"), 0);
    for (const f of ["daily", "weekly", "biweekly", "monthly", "quarterly", "annual", null]) {
        assert.ok(Number.isInteger(monthlyCents(12345, f)), f);
    }
});

test("the subscription total is whole cents and formats as currency (not 154.39666666666665)", () => {
    const s = summarizeSubscriptions(testerRows());
    assert.ok(Number.isInteger(s.monthly.totals.USD));
    assert.equal(s.monthly.totals.USD, 600 + 1242 + 1999 + 9600);
    assert.equal(formatSum(s.monthly), "$134.41");
});

test("the same service under two spellings counts once", () => {
    assert.equal(subscriptionKey({ id: "a", service_name: "Google AI Pro (5 TB) (" }), subscriptionKey({ id: "b", service_name: "Google AI Pro (5 TB)" }));
    const s = summarizeSubscriptions(testerRows());
    const google = s.counted.filter((g) => g.key === "googleaipro");
    assert.equal(google.length, 1);
    assert.equal(google[0].rowIds.length, 2);
    assert.equal(google[0].row.service_name, "Google AI Pro (5 TB)", "the newest email is the one shown");
});

test("the count and total come from the same rows the Active tab lists", () => {
    const s = summarizeSubscriptions(testerRows());
    const activeTab = [...s.counted, ...s.possible];
    assert.equal(s.activeCount, s.counted.length);
    assert.equal(s.monthly.totals.USD, s.counted.reduce((t, g) => t + g.monthlyCents, 0));
    assert.equal(activeTab.length, s.activeCount + s.possibleCount);
    assert.ok(activeTab.length > 0);
    // Expired rows are in no tab and no total
    assert.ok(!activeTab.some((g) => g.row.status !== "active"));
});

test("the free preview is picked from listed subscriptions, never expired ones (the empty Active tab)", () => {
    const s = summarizeSubscriptions(testerRows());
    const shown = [...s.counted, ...s.possible, ...s.canceled, ...s.kept];
    const preview = pickPreviewIds(shown, 5, {
        id: (g) => g.key,
        group: (g) => g.key,
        compare: (a, b) => newestFirst(a.row.email_date ?? null, b.row.email_date ?? null),
    });
    assert.equal(preview.size, 5);
    const activeKeys = new Set([...s.counted, ...s.possible].map((g) => g.key));
    assert.ok([...preview].some((k) => activeKeys.has(k)), "the Active tab shows something");
    assert.ok(![...preview].includes("primestudent"));
});

test("a service counted with high confidence isn't also listed as possible", () => {
    const s = summarizeSubscriptions([
        sub({ service_name: "Netflix", amount: 1549 }),
        sub({ service_name: "Netflix", amount: 1549, confidence: "medium", email_date: "2026-12-05T00:00:00Z" }),
    ]);
    assert.equal(s.activeCount, 1);
    assert.equal(s.possibleCount, 0);
});

test("'Not a subscription' and cancelled rows leave the total", () => {
    const s = summarizeSubscriptions([
        sub({ service_name: "A", amount: 1000 }),
        sub({ service_name: "B", amount: 2000, user_label: "not_recoverable" }),
        sub({ service_name: "C", amount: 3000, status: "canceled" }),
    ]);
    assert.equal(s.monthly.totals.USD, 1000);
    assert.equal(s.notSubscription.length, 1);
    assert.equal(s.canceled.length, 1);
});

// --- Accounts / newsletters ----------------------------------------------------------------------

const svc = (o) => ({ id: `u${++n}`, is_spam: false, is_whitelisted: false, status: "active", last_seen_at: "2026-12-01T00:00:00Z", services: { category: "Shopping" }, ...o });

test("accounts: account rows without a deletion request; spam and newsletters aren't accounts", () => {
    const withDeletion = svc({});
    const rows = [
        svc({}),
        svc({ is_whitelisted: true }),
        svc({ last_seen_at: "2024-01-01T00:00:00Z" }),
        withDeletion,
        svc({ is_spam: true }),
        svc({ services: { category: "Newsletter" } }),
        svc({ is_spam: true, status: "unsubscribed" }),
    ];
    const c = countUserServices(rows, new Set([withDeletion.id]), new Date("2026-12-18T00:00:00Z"));
    assert.deepEqual(c, { accounts: 3, kept: 1, unused: 1, newsletters: 2, withDeletionRequest: 1 });
});

test("the count isn't the scan's raw service total: 908 rows give their own account count", () => {
    // Tester shape: (is_account=false, spam) 372, accounts 269 + 47 spam accounts, 214 neither
    const rows = [
        ...Array.from({ length: 316 }, () => svc({})),
        ...Array.from({ length: 372 }, () => svc({ is_spam: true })),
        ...Array.from({ length: 220 }, () => svc({ services: { category: "Newsletter" } })),
    ];
    const c = countUserServices(rows, new Set());
    assert.equal(c.accounts, 316);
    assert.notEqual(c.accounts, 923);
});

test("fetchAllRows reads past PostgREST's 1000-row cap", async () => {
    const all = Array.from({ length: 2345 }, (_, i) => i);
    const got = await fetchAllRows(async (from, to) => ({ data: all.slice(from, to + 1), error: null }));
    assert.equal(got.length, 2345);
});

test("fetchAllRows throws on a database error instead of returning a partial count", async () => {
    await assert.rejects(fetchAllRows(async () => ({ data: null, error: new Error("boom") })));
});

// --- Onboarding ----------------------------------------------------------------------------------

test("'Ready to scan' shows only when no scan has ever completed", () => {
    const base = { connectedEmail: "me@gmail.com", sweepLoaded: true, scanInProgress: false };
    assert.equal(showReadyToScan({ ...base, hasCompletedScan: false }), true);
    // The bug: once the finished scan was marked read, the latest-unread lookup came back empty
    assert.equal(showReadyToScan({ ...base, hasCompletedScan: true }), false);
    assert.equal(showReadyToScan({ ...base, hasCompletedScan: false, scanInProgress: true }), false);
    assert.equal(showReadyToScan({ ...base, hasCompletedScan: false, sweepLoaded: false }), false);
    assert.equal(showReadyToScan({ ...base, hasCompletedScan: false, connectedEmail: null }), false);
});

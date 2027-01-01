// Pro deletions: consent covering automatic follow-ups, follow-up state, the deletion report PDF, and the
// monthly ghost report helpers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { consentText, CONSENT_TEXT } = await import("../lib/deletion-requests-v2.ts");
const { followUpDue } = await import("../lib/deletion-status.ts");
const { buildDeletionReport, requestLines, summarise, pdfSafe } = await import("../lib/deletion-report.ts");
const { isQuietMonth, nextReportDate, priceRise, reportMonth } = await import("../lib/ghost-report.ts");
const { PAID_PLANS } = await import("../lib/plans.ts");

test("consent: without automatic follow-ups it's unchanged; with them it covers the one follow-up", () => {
    assert.equal(consentText(false), CONSENT_TEXT);
    assert.ok(consentText(true).startsWith(CONSENT_TEXT));
    assert.match(consentText(true), /send one follow-up in the same thread/);
});

test("a follow-up the user must send isn't offered when it goes out automatically", () => {
    const now = new Date("2026-12-17T12:00:00Z");
    const r = { status: "sent", flow_version: 2, follow_up_count: 0, follow_up_due_at: "2026-12-10T00:00:00Z", deletion_method: "email", sent_at: null, next_follow_up_at: null, last_reply_category: null };
    assert.equal(followUpDue(r, now), true);
    assert.equal(followUpDue({ ...r, auto_follow_up: true }, now), false);
});

test("plans: deletions are what Pro sells; Buster includes a limited number", () => {
    assert.ok(PAID_PLANS.buster.features.some((f) => /^10 email deletion requests/.test(f)));
    assert.ok(!PAID_PLANS.buster.features.some((f) => /unlimited/i.test(f) && /deletion/i.test(f)));
    for (const needle of [/Unlimited email deletion requests/, /Automatic follow-ups/, /Deletion report/, /Monthly ghost report/]) {
        assert.ok(PAID_PLANS.pro.features.some((f) => needle.test(f)), String(needle));
    }
});

const base = {
    service_name: "Acme",
    domain: "acme.com",
    status: "completed",
    flow_version: 2,
    sender_email: "me@gmail.com",
    receiver_email: "privacy@acme.com",
    created_at: "2026-11-01T10:00:00Z",
    sent_at: "2026-11-01T10:05:00Z",
    jurisdiction: "gdpr",
    legal_due_at: "2026-12-01T10:05:00Z",
    follow_up_count: 1,
    last_follow_up_at: "2026-12-02T09:00:00Z",
    last_reply_at: "2026-12-05T08:00:00Z",
    last_reply_category: "completed",
    completed_at: "2026-12-05T08:00:00Z",
    no_reply_at: null,
};

test("deletion report: a line for each fact on record, nothing invented", () => {
    const lines = Object.fromEntries(requestLines(base));
    assert.equal(lines.Status, "Deleted");
    assert.equal(lines.Sent, "1 November 2026");
    assert.equal(lines.From, "me@gmail.com");
    assert.equal(lines.To, "privacy@acme.com");
    assert.equal(lines["Legal basis"], "GDPR (Article 17)");
    assert.equal(lines["Follow-up sent"], "2 December 2026");
    assert.match(lines["Last reply"], /5 December 2026 \(Confirmed your account is deleted\)/);
    assert.equal(lines.Deleted, "5 December 2026");
    assert.equal(lines["Marked no reply"], undefined);

    const queued = Object.fromEntries(requestLines({ ...base, status: "queued", sent_at: null, follow_up_count: 0, last_reply_at: null, completed_at: null }));
    assert.equal(queued.Sent, "Not yet (queued)");
    assert.equal(queued["Follow-up sent"], undefined);
});

test("deletion report: summary counts by outcome", () => {
    const s = summarise([base, { ...base, status: "sent" }, { ...base, status: "refused" }, { ...base, status: "no_reply" }, { ...base, status: "failed" }]);
    assert.deepEqual(s, { total: 5, deleted: 1, waiting: 1, refused: 1, noReply: 1, other: 1 });
});

test("deletion report: text the PDF fonts can't draw is replaced, not a crash", () => {
    assert.equal(pdfSafe("Café “Zoë” – ok…"), 'Café "Zoë" - ok...');
    assert.equal(pdfSafe("東京 shop"), "?? shop");
});

test("deletion report: builds a PDF, across pages, with non-Latin names", async () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ ...base, service_name: i === 3 ? "東京ストア" : `Company ${i}` }));
    const bytes = await buildDeletionReport({ accountEmail: "me@gmail.com", fullName: "Sam Doe", generatedAt: new Date("2026-12-17T12:00:00Z"), requests: many });
    assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), "%PDF-");
    const empty = await buildDeletionReport({ accountEmail: null, fullName: null, generatedAt: new Date(), requests: [] });
    assert.ok(empty.length > 500);
});

test("ghost report helpers", () => {
    const quiet = { newAccounts: { count: 0, names: [] }, newBreaches: [], olderFound: { accounts: 0, breaches: 0 }, priceIncreases: [], expiringSoon: [], deletionsSent: 0, deletionsConfirmed: [], foundCents: 0 };
    assert.equal(isQuietMonth(quiet), true);
    assert.equal(isQuietMonth({ ...quiet, priceIncreases: [{ service: "Netflix", oldCents: 1549, newCents: 1799, frequency: "monthly" }] }), false);
    assert.equal(isQuietMonth({ ...quiet, olderFound: { accounts: 3, breaches: 0 } }), false);
    assert.equal(priceRise({ oldCents: 1998, newCents: 2098 }), "5%");
    assert.doesNotMatch(readFileSync(new URL("../app/(protected)/dashboard/ghost-report/page.tsx", import.meta.url), "utf8"), /currency|foundCents/);
    assert.equal(reportMonth("2026-11-01"), "November 2026");
    assert.equal(nextReportDate(new Date("2026-12-17T12:00:00Z")).toISOString(), "2027-01-01T00:00:00.000Z");
});

// Many companies only delete accounts on their own site, so "unlimited deletions" promised too much
test("plans promise deletion requests by email, not deletions, and daily breach checks, not real-time ones", () => {
    const files = ["lib/plans.ts", "app/(home)/_components/pricing-section.tsx", "app/(protected)/dashboard/billing/page.tsx"];
    for (const file of files) {
        const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
        assert.doesNotMatch(text, /unlimited deletions/i, file);
        assert.doesNotMatch(text, /real-time breach/i, file);
    }
});

// Beta retest items 1-4: scans queue instead of failing, "Scan all" queues every inbox, the app shows
// each inbox's state, and the "scan complete" line uses the dashboard's numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { inboxScanState, latestPerInbox, scanAllowance, inboxesToQueue, scanResultSummary, isActiveSweep, ACTIVE_SWEEP_STATUSES } = await import("../lib/sweep-queue.ts");

const row = (o) => ({ id: "s", email: "a@x.com", email_provider: "gmail", status: "pending", progress: 0, attempts: 0, ...o });

test("each inbox says what its scan is doing", () => {
    assert.deepEqual(inboxScanState(row({})), { state: "queued", label: "Queued" });
    assert.deepEqual(inboxScanState(row({ attempts: 2 })), { state: "retrying", label: "Failed, retrying" });
    assert.deepEqual(inboxScanState(row({ status: "metadata_extraction", progress: 40 })), { state: "scanning", label: "Scanning 40%" });
    assert.deepEqual(inboxScanState(row({ status: "completed", emails_scanned: 900 })), { state: "done", label: "Done" });
    assert.deepEqual(inboxScanState(row({ status: "completed", emails_scanned: 0 })), { state: "done", label: "Done: no new emails" });
    assert.equal(inboxScanState(row({ status: "failed" })).state, "failed");
    assert.ok(isActiveSweep("value_extraction") && !isActiveSweep("completed"));
});

test("the newest scan per inbox", () => {
    const rows = [
        row({ id: "old", created_at: "2026-12-19T01:00:00Z", status: "failed" }),
        row({ id: "new", created_at: "2026-12-19T02:00:00Z", status: "completed" }),
        row({ id: "b", email: "B@x.com", email_provider: "outlook", created_at: "2026-12-19T01:30:00Z" }),
    ];
    assert.deepEqual(latestPerInbox(rows).map((r) => r.id), ["new", "b"]);
});

test("plan limits count queued scans, so queueing can't go past them", () => {
    assert.equal(scanAllowance({ plan: "pro", scanCreditsRemaining: 0, completedThisMonth: 9, active: 3 }), Infinity);
    assert.equal(scanAllowance({ plan: "free", scanCreditsRemaining: null, completedThisMonth: 0, active: 0 }), 1);
    assert.equal(scanAllowance({ plan: "free", scanCreditsRemaining: null, completedThisMonth: 0, active: 1 }), 0);
    assert.equal(scanAllowance({ plan: "free", scanCreditsRemaining: null, completedThisMonth: 1, active: 0 }), 0);
    assert.equal(scanAllowance({ plan: "buster", scanCreditsRemaining: 3, completedThisMonth: 0, active: 1 }), 2);
    assert.equal(scanAllowance({ plan: "buster", scanCreditsRemaining: 0, completedThisMonth: 0, active: 0 }), 1, "a used-up pass falls back to the free scan");
});

test("Scan all skips inboxes already queued or scanning", () => {
    const connected = [{ email: "a@x.com", provider: "gmail" }, { email: "b@x.com", provider: "outlook" }, { email: "c@x.com", provider: "gmail" }];
    assert.deepEqual(inboxesToQueue(connected, [{ email: "A@x.com", email_provider: "gmail" }]).map((i) => i.email), ["b@x.com", "c@x.com"]);
});

test("the scan-complete line uses the dashboard's counts, labelled new vs total", () => {
    assert.equal(scanResultSummary({ accountsTotal: 512, accountsNew: 23, emailsScanned: 9000, breachesFound: 0 }), "23 new accounts, 512 total.");
    assert.equal(scanResultSummary({ accountsTotal: 40, accountsNew: 40, emailsScanned: 100, breachesFound: 2 }), "40 accounts, 2 with a breach.");
    assert.equal(scanResultSummary({ accountsTotal: null, accountsNew: null, emailsScanned: 100 }), "Your dashboard is up to date.");
    assert.match(scanResultSummary({ accountsTotal: 512, accountsNew: 0, emailsScanned: 0 }), /No new emails/);
});

test("starting a scan queues instead of refusing because another inbox is busy", () => {
    const run = readFileSync("app/api/sweep/run/route.ts", "utf8");
    assert.doesNotMatch(run, /\.in\("status", \["pending", "processing"\]\)/, "no user-wide 'already running' refusal");
    assert.match(run, /loadScanContext/);
    const all = readFileSync("app/api/sweep/run-all/route.ts", "utf8");
    assert.match(all, /batchId/);
    assert.match(all, /inboxesToQueue/);
    const title = readFileSync("app/(protected)/dashboard/_components/dashboard_page_title.tsx", "utf8");
    assert.doesNotMatch(title, /Detected \$\{latestSweep\.servicesFound/);
});

test("a scan can be cancelled at every stage, including the last ones", () => {
    // Same stages as IN_PROGRESS_STATUSES in ghostsweep-api src/utils/sweep-claim.ts, plus the queue
    assert.deepEqual([...ACTIVE_SWEEP_STATUSES], [
        "pending", "processing", "account_discovery", "metadata_extraction", "service_normalisation",
        "account_classification", "data_ingestion", "newsletter_extraction", "value_extraction",
    ]);
    const route = readFileSync(new URL("../app/api/sweep/cancel/[id]/route.ts", import.meta.url), "utf8");
    assert.match(route, /allowedToCancelStatuses[^=]*= ACTIVE_SWEEP_STATUSES;/, "Cancel must use the shared list, not its own copy");
});

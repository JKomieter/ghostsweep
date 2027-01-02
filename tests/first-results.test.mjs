// After paying with no scan results, people were sent to an empty account list, and most cancelled that day.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { BEFORE_FIRST_RESULTS, firstScanStep } = await import("../lib/first-results.ts");
const read = (p) => readFileSync(new URL(`../app/(protected)/dashboard/${p}`, import.meta.url), "utf8");

test("the step is the one thing that gets results", () => {
    const s = (o) => firstScanStep({ anyActive: false, status: null, inboxes: 1, ...o });
    assert.equal(s({ inboxes: 0 }), "connect");
    assert.equal(s({}), "scan");
    assert.equal(s({ anyActive: true, status: "processing" }), "scanning");
    assert.equal(s({ status: "pending" }), "scanning");
    assert.equal(s({ status: "failed" }), "failed");
    // A disconnected inbox can't be scanned again
    assert.equal(s({ status: "failed", inboxes: 0 }), "connect");
});

test("before the first results, nothing points at the empty account list", () => {
    assert.doesNotMatch(BEFORE_FIRST_RESULTS.join(" "), /accounts list|go to/i);
    const page = read("billing/success/page.tsx");
    assert.match(page, /hasResults \? WITH_RESULTS : BEFORE_FIRST_RESULTS/);
    assert.match(page, /\{hasResults && \(\s*<Button[^>]*>\s*<Link href="\/dashboard\/accounts">/);
});

test("when the scan finishes, the first accounts to delete load", () => {
    assert.match(read("_components/deletion_requests/ready_requests.tsx"), /<FirstScanStep onResults=\{onResults\} \/>/);
    assert.match(read("_components/dashboard_page_title.tsx"), /invalidateQueries\(\{ queryKey: \["ready-requests"\] \}\)/);
    // Checking from here must not mark the scan read: the dashboard still has to announce it
    assert.match(read("_components/first_scan_step.tsx"), /status\/latest\?includeRead=true/);
});

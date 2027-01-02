// A scan cancelled while it waited to retry kept saying "we'll retry automatically", and every cancelled scan
// was reported as still running, so its banner never went away.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { inboxScanState, isActiveSweep } = await import("../lib/sweep-queue.ts");
const { firstScanStep } = await import("../lib/first-results.ts");
const read = (p) => readFileSync(new URL(`../app/${p}`, import.meta.url), "utf8");

test("cancelling clears the promise to retry", () => {
    const update = /\.update\(\{([\s\S]*?)\}\)/.exec(read("api/sweep/cancel/[id]/route.ts"))[1];
    for (const field of [/status: "cancelled"/, /error_message: null/, /next_attempt_at: null/, /is_read: true/]) assert.match(update, field);
});

test("a cancelled scan is reported as cancelled, never as running or retrying", () => {
    const route = read("api/sweep/status/latest/route.ts");
    assert.match(route, /rawStatus === "completed" \|\| rawStatus === "failed" \|\| rawStatus === "cancelled"/);
    assert.match(route, /status === "cancelled" \? null : sweep\.error_message/);
    assert.equal(isActiveSweep("cancelled"), false);
    // Even with a retry already scheduled
    assert.deepEqual(inboxScanState({ status: "cancelled", attempts: 2, next_attempt_at: "2027-01-01T21:44:44Z" }), { state: "cancelled", label: "Cancelled" });
});

test("after cancelling, the next step is to start a scan, and no page keeps checking", () => {
    assert.equal(firstScanStep({ anyActive: false, status: "cancelled", inboxes: 1 }), "scan");
    for (const f of ["dashboard_page_title", "app_header"]) {
        assert.doesNotMatch(read(`(protected)/dashboard/_components/${f}.tsx`), /data\.status === "processing" \|\| data\.status === "cancelled"/, f);
    }
});

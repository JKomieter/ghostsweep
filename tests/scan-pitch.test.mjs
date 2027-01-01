// The upgrade headline uses the user's own scan results, and only what the scan actually found.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { scanHeadline } = await import("../lib/scan-pitch.ts");

const usd = (cents) => ({ totals: cents ? { USD: cents } : {}, unknown: 0 });

test("names everything the scan found", () => {
    assert.equal(
        scanHeadline({ accounts: 214, breaches: 9, value: usd(4300) }),
        "214 accounts hold your data, 9 breaches exposed them, and $43 is waiting to be claimed.",
    );
});

test("leaves out what wasn't found or couldn't be checked", () => {
    assert.equal(scanHeadline({ accounts: 12, breaches: 0, value: usd(0) }), "12 accounts hold your data.");
    assert.equal(scanHeadline({ accounts: 12, breaches: null, value: usd(0) }), "12 accounts hold your data.");
    assert.equal(scanHeadline({ accounts: 0, breaches: 3, value: usd(1999) }), "$19.99 is waiting to be claimed.");
    assert.equal(scanHeadline({ accounts: 1, breaches: 1, value: usd(0) }), "1 account holds your data, and 1 breach exposed it.");
});

test("no finds, no personal headline", () => {
    assert.equal(scanHeadline({ accounts: 0, breaches: 0, value: usd(0) }), null);
    assert.equal(scanHeadline({ accounts: 0, breaches: null, value: usd(0) }), null);
});

test("the free-scan teaser recommends Annual, shown per month like the upgrade dialog", () => {
    const src = readFileSync(new URL("../app/(protected)/dashboard/_components/freemium_upgrade_teaser.tsx", import.meta.url), "utf8");
    assert.match(src, /const RECOMMENDED = PAID_PLANS\.sentinel;/);
    assert.match(src, /\{RECOMMENDED\.cta\} · \{ANNUAL_MONTHLY_EQUIVALENT\}/);
    assert.match(src, /\{RECOMMENDED\.price\} billed yearly/);
    assert.match(src, /Compare plans/, "the other plans are one click away");
});

test("other currencies keep their own symbol, and amounts with no known currency are counted, not guessed", () => {
    assert.equal(scanHeadline({ accounts: 0, breaches: 0, value: { totals: { USD: 1000, GBP: 4500 }, unknown: 2 } }), "£45 + $10 is waiting to be claimed.");
    assert.equal(scanHeadline({ accounts: 2, breaches: 0, value: { totals: {}, unknown: 3 } }), "2 accounts hold your data, and 3 gift cards or credits are waiting to be claimed.");
});

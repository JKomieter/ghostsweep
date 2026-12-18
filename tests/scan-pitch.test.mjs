// The upgrade headline uses the user's own scan results, and only what the scan actually found.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { scanHeadline } = await import("../lib/scan-pitch.ts");

test("names everything the scan found", () => {
    assert.equal(
        scanHeadline({ accounts: 214, breaches: 9, valueCents: 4300 }),
        "214 accounts hold your data, 9 breaches exposed them, and $43.00 is waiting to be claimed.",
    );
});

test("leaves out what wasn't found or couldn't be checked", () => {
    assert.equal(scanHeadline({ accounts: 12, breaches: 0, valueCents: 0 }), "12 accounts hold your data.");
    assert.equal(scanHeadline({ accounts: 12, breaches: null, valueCents: 0 }), "12 accounts hold your data.");
    assert.equal(scanHeadline({ accounts: 0, breaches: 3, valueCents: 1999 }), "$19.99 is waiting to be claimed.");
    assert.equal(scanHeadline({ accounts: 1, breaches: 1, valueCents: 0 }), "1 account holds your data, and 1 breach exposed it.");
});

test("no finds, no personal headline", () => {
    assert.equal(scanHeadline({ accounts: 0, breaches: 0, valueCents: 0 }), null);
    assert.equal(scanHeadline({ accounts: 0, breaches: null, valueCents: 0 }), null);
});

test("the free-scan teaser features Annual per month, like the upgrade dialog", () => {
    const src = readFileSync(new URL("../app/(protected)/dashboard/_components/freemium_upgrade_teaser.tsx", import.meta.url), "utf8");
    const plans = src.slice(src.indexOf("const TEASER_PLANS"), src.indexOf("];", src.indexOf("const TEASER_PLANS")));
    const annual = plans.split("\n").find((l) => l.includes('id: "sentinel"')) ?? "";
    assert.ok(annual.includes("featured: true") && annual.includes("perMonth: ANNUAL_MONTHLY_EQUIVALENT"), annual);
    assert.ok(plans.indexOf('"sentinel"') < plans.indexOf('"pro"'));
});

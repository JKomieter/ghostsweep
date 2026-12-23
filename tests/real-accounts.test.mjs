// Only accounts the user created are listed and counted: a sender the scan found no account
// evidence for (a one-off email, a parcel tracker, a review request) isn't an account or a newsletter.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { isAccountRow, isNewsletterRow } = await import("../lib/account-risk.ts");

const svc = { category: "Other", domain: "pal.example" };
const oneOff = { is_spam: false, is_account: false, status: null };

test("no account evidence: not an account, not a newsletter", () => {
    assert.equal(isAccountRow(oneOff, svc), false);
    assert.equal(isNewsletterRow(oneOff, svc), false);
    assert.equal(isAccountRow({ ...oneOff, is_account: true }, svc), true);
});

test("rows the user acted on, imports and breach additions still count", () => {
    assert.equal(isAccountRow({ ...oneOff, status: "deleted" }, svc), true);
    assert.equal(isAccountRow({ ...oneOff, source: "password_manager" }, svc), true);
    assert.equal(isAccountRow({ ...oneOff, source: "breach" }, svc), true);
    assert.equal(isAccountRow({ ...oneOff, status: "unsubscribed" }, svc), false);
});

test("banks and government stay listed; shipping carriers need evidence", () => {
    assert.equal(isAccountRow(oneOff, { category: "Other", domain: "irs.gov" }), true);
    assert.equal(isAccountRow(oneOff, { category: "Other", domain: "ups.com" }), false);
    assert.equal(isAccountRow({ ...oneOff, is_account: true }, { category: "Other", domain: "ups.com" }), true);
});

test("spam senders are newsletters, not accounts", () => {
    assert.equal(isNewsletterRow({ is_spam: true, is_account: false, status: null }, svc), true);
});

test("every query feeding the account rule selects is_account", () => {
    for (const p of ["app/api/urgency/route.ts", "app/api/dashboard/progress/route.ts", "app/api/stripe/retention/route.ts", "lib/user-counts.ts", "lib/privacy-score.ts", "app/api/dashboard/accounts/route.ts", "app/api/dashboard/newsletters/route.ts"]) {
        assert.match(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"), /is_account/, p);
    }
});

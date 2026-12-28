// Newsletters never list important senders (beta bug list item 5): they count as accounts, so the
// Accounts page shows them, the Newsletters page and its counts don't, and batch unsubscribe skips them.
import { test } from "node:test";
import assert from "node:assert/strict";

const { protectedReason, PROTECTED_REASON_LABEL } = await import("../lib/protected-senders.ts");
const { isAccountRow } = await import("../lib/account-risk.ts");
const { countUserServices } = await import("../lib/user-counts.ts");

test("banks, brokers, loans, government, .edu, email providers, utilities, healthcare and shipping are protected", () => {
    const cases = {
        "chase.com": "financial", "schwab.com": "financial", "navient.com": "financial", "studentaid.gov": "government",
        "irs.gov": "government", "harvard.edu": "education", "accounts.google.com": "email_provider", "xfinity.com": "utilities",
        "kp.org": "healthcare", "ups.com": "shipping", "royalmail.com": "shipping",
    };
    for (const [domain, reason] of Object.entries(cases)) assert.equal(protectedReason({ domain }), reason, domain);
    for (const r of Object.values(cases)) assert.ok(PROTECTED_REASON_LABEL[r]);
});

test("a newsletter-flagged bank is an account, a real newsletter isn't", () => {
    assert.equal(isAccountRow({ is_spam: true }, { category: "Newsletter", domain: "email.chase.com" }), true);
    assert.equal(isAccountRow({ is_spam: true }, [{ category: "Financial & Payments", domain: "promo.example.com" }]), true);
    assert.equal(isAccountRow({ is_spam: true }, { category: "Newsletter", domain: "morningbrew.com" }), false);
    assert.equal(isAccountRow({ is_spam: false }, { category: "Shopping & E-commerce", domain: "etsy.com" }), true);
});

test("counts: a protected sender moves from newsletters to accounts", () => {
    const row = (domain, category = "Newsletter") => ({ id: domain, is_spam: true, status: "active", last_seen_at: "2026-12-01T00:00:00Z", services: { category, domain } });
    const c = countUserServices([row("usps.com"), row("morningbrew.com"), row("irs.gov")], new Set());
    assert.equal(c.accounts, 2);
    assert.equal(c.newsletters, 1);
});

test("an invoice or receipt from a billing tool isn't an account without evidence", () => {
    const row = (is_account) => ({ is_spam: false, is_account, status: null });
    for (const domain of ["squareup.com", "bill.com", "sg-co.joistapp.com", "intuit.com"]) {
        const service = { domain, category: "Financial & Payments" };
        assert.equal(isAccountRow(row(false), service), false, domain);
        assert.equal(isAccountRow(row(true), service), true, domain);
        assert.equal(isAccountRow({ ...row(false), status: "deleted" }, service), true, domain);
    }
    // A bank stays listed whatever the scan thought
    assert.equal(isAccountRow(row(false), { domain: "chase.com", category: "Financial & Payments" }), true);
});

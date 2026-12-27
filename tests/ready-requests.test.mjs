// The first deletion requests we suggest after someone pays, and the failed-payment banner.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { shortlistReady, canBeReady } = await import("../lib/ready-requests.ts");
const { planIsActive } = await import("../lib/plans.ts");
const { paymentProblem } = await import("../lib/payment-problem.ts");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const NOW = new Date("2026-12-27T12:00:00Z");
const playbook = { deletion_url: null, deletion_email: "privacy@acme.com", verified_at: null, email_status: "unchecked" };
const row = (over = {}, service = {}) => ({
    id: "a",
    service_id: "s-a",
    is_spam: false,
    is_account: true,
    is_whitelisted: false,
    status: null,
    source: "gmail",
    first_seen_at: "2018-01-01T00:00:00Z",
    last_seen_at: "2024-01-01T00:00:00Z",
    services: { category: "Gaming", domain: "acme.com", service_deletion_playbooks: playbook, ...service },
    ...over,
});
const ids = (rows, requested = [], breaches = new Map()) => shortlistReady(rows, new Set(requested), breaches, NOW).map((a) => a.id);

test("suggests an unused account with a trusted deletion address", () => {
    assert.deepEqual(ids([row()]), ["a"]);
});

test("never suggests an account in use, kept, deleted, already requested or of unknown use", () => {
    assert.deepEqual(ids([row({ last_seen_at: "2026-06-01T00:00:00Z" })]), []);
    assert.deepEqual(ids([row({ last_seen_at: null })]), []);
    assert.deepEqual(ids([row({ is_whitelisted: true })]), []);
    assert.deepEqual(ids([row({ status: "deleted" })]), []);
    assert.deepEqual(ids([row()], ["a"]), []);
});

test("never suggests a bank, a school, a newsletter or a company we can't email", () => {
    assert.deepEqual(ids([row({}, { domain: "chase.com", service_deletion_playbooks: { ...playbook, deletion_email: "privacy@chase.com" } })]), []);
    assert.deepEqual(ids([row({}, { domain: "mit.edu", service_deletion_playbooks: { ...playbook, deletion_email: "privacy@mit.edu" } })]), []);
    assert.deepEqual(ids([row({ is_account: false, is_spam: true })]), []);
    assert.deepEqual(ids([row({}, { service_deletion_playbooks: null })]), []);
    assert.deepEqual(ids([row({}, { service_deletion_playbooks: { ...playbook, email_status: "invalid", deletion_email: "x@other.ae" } })]), []);
});

test("riskiest first: a breached account leads", () => {
    const breaches = new Map([["s-b", [{ name: "Acme", breach_date: "2020-01-01", data_classes: ["Passwords"] }]]]);
    assert.deepEqual(ids([row(), row({ id: "b", service_id: "s-b" })], [], breaches), ["b", "a"]);
});

test("an inbox that only needs send permission still counts; other blocks don't", () => {
    assert.equal(canBeReady({ eligible: true }), true);
    assert.equal(canBeReady({ eligible: false, code: "GMAIL_SEND_NOT_ALLOWED" }), true);
    assert.equal(canBeReady({ eligible: false, code: "OUTLOOK_SEND_NOT_ALLOWED" }), true);
    assert.equal(canBeReady({ eligible: false, code: "SENDER_NOT_CONNECTED" }), false);
    assert.equal(canBeReady({ eligible: false, code: "UNTRUSTED_EMAIL" }), false);
});

test("the plan counts as switched on: annual is stored as pro, and Buster isn't enough for Pro", () => {
    assert.equal(planIsActive("sentinel", "pro"), true);
    assert.equal(planIsActive("pro", "buster"), false);
    assert.equal(planIsActive("pro", "free"), false);
    assert.equal(planIsActive("buster", "buster"), true);
    assert.equal(planIsActive("buster", "free"), false);
});

test("the suggestion only opens the send dialog, which asks for consent; it never sends by itself", () => {
    const src = read("app/(protected)/dashboard/_components/deletion_requests/ready_requests.tsx");
    assert.match(src, /<SendRequestsDialog/);
    assert.doesNotMatch(src, /deletion_requests\/queue/);
    assert.match(read("app/(protected)/dashboard/billing/success/page.tsx"), /<ReadyRequests bought=\{trackedPlan\}/);
});

const invoice = (over = {}) => ({
    status: "open",
    amount_remaining: 1299,
    currency: "usd",
    next_payment_attempt: Math.floor(new Date("2026-12-30T09:00:00Z") / 1000),
    hosted_invoice_url: "https://invoice.stripe.com/i/x",
    ...over,
});

test("a failed renewal shows what's owed and when it's tried again", () => {
    assert.deepEqual(paymentProblem([{ status: "past_due", latest_invoice: invoice() }], NOW), {
        amount: 12.99,
        currency: "USD",
        retryAt: "2026-12-30T09:00:00.000Z",
        payUrl: "https://invoice.stripe.com/i/x",
    });
    assert.equal(paymentProblem([{ status: "unpaid", latest_invoice: invoice({ next_payment_attempt: null }) }], NOW).retryAt, null);
});

test("no banner when nothing is owed, or for a checkout that was never finished", () => {
    assert.equal(paymentProblem([], NOW), null);
    assert.equal(paymentProblem([{ status: "active", latest_invoice: invoice({ status: "paid", amount_remaining: 0 }) }], NOW), null);
    assert.equal(paymentProblem([{ status: "past_due", latest_invoice: invoice({ status: "paid", amount_remaining: 0 }) }], NOW), null);
    assert.equal(paymentProblem([{ status: "incomplete", latest_invoice: invoice() }], NOW), null);
});

test("the failed-payment banner is on every dashboard page", () => {
    assert.match(read("app/(protected)/dashboard/layout.tsx"), /<PaymentFailedBanner \/>/);
});

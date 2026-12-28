// Before someone pays, they see how many accounts we can really send a request for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { countDeletionMix, deletionMixText } = await import("../lib/deletion-mix.ts");

let n = 0;
const email = { deletion_email: "privacy@shop.com", deletion_url: null, verified_at: "2026-12-01", email_status: "unchecked" };
const page = { deletion_email: null, deletion_url: "https://shop.com/delete", verified_at: null, email_status: null };
const row = (playbook, o = {}, service = {}) => ({
    id: `u${++n}`, is_spam: false, is_account: true, is_whitelisted: false, status: "active", email_provider: "gmail",
    services: { category: "Shopping", domain: "shop.com", service_deletion_playbooks: playbook, ...service }, ...o,
});

test("counts each account by how it's really deleted", () => {
    const unsafe = { ...email, deletion_email: "someone@elsewhere.com", verified_at: null };
    const bounced = { ...email, email_status: "bounced" };
    assert.deepEqual(countDeletionMix([row(email), row([email]), row(page), row(null), row(unsafe), row(bounced)], new Set()), { send: 2, website: 1, byHand: 3 });
});

test("an imported account with no inbox to send from isn't promised as one we send", () => {
    assert.deepEqual(countDeletionMix([row(email, { email_provider: null })], new Set()), { send: 0, website: 0, byHand: 1 });
});

test("leaves out accounts they keep, already dealt with, or that aren't for deleting", () => {
    const requested = row(email);
    const rows = [requested, row(email, { is_whitelisted: true }), row(email, { status: "deleted" }), row(email, { is_spam: true }), row(email, {}, { domain: "chase.com", category: "Financial & Payments" })];
    assert.deepEqual(countDeletionMix(rows, new Set([requested.id])), { send: 0, website: 0, byHand: 0 });
});

test("the message says what we do and what they do", () => {
    const t = deletionMixText({ send: 28, website: 22, byHand: 187 });
    assert.equal(t.title, "We can send the deletion request for 28 of your accounts");
    assert.equal(t.body, "Another 22 have a deletion page we link you to. For the rest, you get written steps to follow. Each company decides how accounts are deleted, so we can't close them all for you.");
    assert.match(deletionMixText({ send: 0, website: 1, byHand: 0 }).body, /^1 has a deletion page we link you to\. Each/);
    assert.match(deletionMixText({ send: 0, website: 0, byHand: 4 }).title, /You delete these accounts yourself/);
    assert.equal(deletionMixText({ send: 0, website: 0, byHand: 0 }), null);
    assert.equal(deletionMixText(undefined), null);
    // The Buster Pass has a limit
    assert.match(deletionMixText({ send: 28, website: 0, byHand: 0 }, 10).body, /^This pass includes 10 of them\./);
    assert.doesNotMatch(deletionMixText({ send: 8, website: 0, byHand: 0 }, 10).body, /This pass/);
});

test("every place that leads to checkout shows it, and none promises to delete every account", () => {
    for (const p of ["_components/upgrade_paywall.tsx", "_components/freemium_upgrade_teaser.tsx", "billing/page.tsx"]) {
        const src = readFileSync(new URL(`../app/(protected)/dashboard/${p}`, import.meta.url), "utf8");
        assert.match(src, /<DeletionMixNote/, p);
        assert.doesNotMatch(src, /delete every account|one-click tools to remove/i, p);
    }
    assert.doesNotMatch(readFileSync(new URL("../app/(home)/how-it-works/page.tsx", import.meta.url), "utf8"), /real-time/i);
});

test("the dashboard offer says the free scan's 2 years is only for gift cards and subscriptions", () => {
    const src = readFileSync(new URL("../app/(protected)/dashboard/_components/freemium_upgrade_teaser.tsx", import.meta.url), "utf8");
    assert.match(src, /\["Accounts", "Up to 20 years", "Up to 20 years"\]/);
    assert.match(src, /\["Gift cards and subscriptions", "2 years", "5 years"\]/);
    assert.doesNotMatch(src, /"History"/);
});

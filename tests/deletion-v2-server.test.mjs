// Deletion requests v2 on the server: which accounts can get a request, the safety check, the feature
// flag, and the fake Gmail sender (nothing is sent in development or tests).
import { test } from "node:test";
import assert from "node:assert/strict";

delete process.env.GMAIL_TRANSPORT;
process.env.NODE_ENV = "test";

const { toCandidate, safetyWarnings } = await import("../lib/deletion-requests-v2.ts");
const { flagBucket, flagOnFor, isFeatureEnabled } = await import("../lib/feature-flags.ts");
const { default: sendEmail, gmailTransport, isFakeThreadId } = await import("../utils/send_email.ts");

const NOW = new Date("2026-12-17T12:00:00Z");
const service = (over = {}) => ({
    id: "svc-1",
    name: "Acme",
    domain: "acme.com",
    category: "Shopping & E-commerce",
    logo_url: null,
    service_deletion_playbooks: { deletion_email: "privacy@acme.com", verified_at: null, email_status: "unchecked" },
    ...over,
});
const account = (over = {}) => ({
    id: "us-1",
    service_id: "svc-1",
    email: "me@gmail.com",
    email_provider: "gmail",
    last_seen_at: "2024-01-01T00:00:00Z",
    services: service(),
    ...over,
});
const senders = new Map([
    ["me@gmail.com", { provider: "gmail", canSend: true }],
    ["me@outlook.com", { provider: "outlook", canSend: true }],
    ["readonly@outlook.com", { provider: "outlook", canSend: false }],
]);

test("eligible: a trusted deletion address, a connected Gmail sender, nothing under way", () => {
    const c = toCandidate(account(), senders, null);
    assert.equal(c.eligible, true);
    assert.equal(c.receiver, "privacy@acme.com");
});

test("no contact email, or one we can't vouch for: no send (we never invent addresses)", () => {
    const none = toCandidate(account({ services: service({ service_deletion_playbooks: null }) }), senders, null);
    assert.equal(none.code, "NO_DELETION_EMAIL");
    assert.equal(none.receiver, null);
    const offDomain = toCandidate(
        account({ services: service({ service_deletion_playbooks: { deletion_email: "help@other.ae", verified_at: null, email_status: "unchecked" } }) }),
        senders,
        null,
    );
    assert.equal(offDomain.code, "UNTRUSTED_EMAIL");
    const verified = toCandidate(
        account({ services: service({ service_deletion_playbooks: { deletion_email: "help@other.ae", verified_at: "2026-01-01", email_status: "unchecked" } }) }),
        senders,
        null,
    );
    assert.equal(verified.eligible, true);
    const dead = toCandidate(
        account({ services: service({ service_deletion_playbooks: { deletion_email: "privacy@acme.com", verified_at: null, email_status: "bounced" } }) }),
        senders,
        null,
    );
    assert.equal(dead.code, "EMAIL_DEAD");
});

test("disconnected mailboxes and unknown providers can't be sent from", () => {
    assert.equal(toCandidate(account({ email: null }), senders, null).code, "NOT_GMAIL");
    assert.equal(toCandidate(account({ email: "old@gmail.com" }), senders, null).code, "SENDER_NOT_CONNECTED");
    // Found in Gmail, but the same address is only connected as Outlook (or the other way round)
    assert.equal(toCandidate(account({ email: "me@outlook.com" }), senders, null).code, "SENDER_NOT_CONNECTED");
});

test("Outlook: sends once the user allowed sending from that address, read-only until then", () => {
    const ok = toCandidate(account({ email: "Me@Outlook.com", email_provider: "outlook" }), senders, null);
    assert.equal(ok.eligible, true);
    assert.equal(ok.sender_provider, "outlook");
    assert.equal(ok.receiver, "privacy@acme.com");

    const readOnly = toCandidate(account({ email: "readonly@outlook.com", email_provider: "outlook" }), senders, null);
    assert.equal(readOnly.eligible, false);
    assert.equal(readOnly.code, "OUTLOOK_SEND_NOT_ALLOWED");
    assert.equal(readOnly.receiver, null);
});

test("one request per account at a time", () => {
    assert.equal(toCandidate(account(), senders, { status: "queued", deletion_method: "email" }).code, "ALREADY_ACTIVE");
    assert.equal(toCandidate(account(), senders, { status: "refused", deletion_method: "email" }).eligible, true);
});

test("safety check: money left, active subscription, sensitive category, recent use", () => {
    const c = toCandidate(account({ last_seen_at: "2026-12-07T12:00:00Z", services: service({ category: "Financial & Payments" }) }), senders, null);
    const values = [
        { service_id: "svc-1", type: "gift_card", amount: 2500, currency: "USD", status: "active", confidence: "high", expiry_state: "active" },
        { service_id: "svc-1", type: "rewards", amount: 250, currency: "USD", status: "active", confidence: "medium" },
        { service_id: "svc-1", type: "subscription", amount: 999, status: "active", confidence: "high" },
        { service_id: "svc-2", type: "gift_card", amount: 10000, status: "active", confidence: "high" }, // another service
        { service_id: "svc-1", type: "gift_card", amount: 5000, status: "recovered", confidence: "high" }, // already used
    ];
    const warnings = safetyWarnings(c, values, NOW);
    const kinds = warnings.map((w) => w.kind);
    assert.deepEqual(kinds, ["money", "subscription", "sensitive", "recent"]);
    assert.match(warnings[0].message, /\$27\.50/);
    assert.match(warnings[3].message, /10 days ago/);
});

test("safety check: nothing to say about an old, ordinary account", () => {
    assert.deepEqual(safetyWarnings(toCandidate(account(), senders, null), [], NOW), []);
});

test("feature flag: off unless enabled; allowlist and a stable percentage", () => {
    const key = "deletion_requests_v2";
    assert.equal(flagOnFor(key, null, "u1"), false);
    assert.equal(flagOnFor(key, { enabled: false, rollout_percent: 100, user_ids: ["u1"] }, "u1"), false);
    assert.equal(flagOnFor(key, { enabled: true, rollout_percent: 0, user_ids: ["u1"] }, "u1"), true);
    assert.equal(flagOnFor(key, { enabled: true, rollout_percent: 0, user_ids: [] }, "u1"), false);
    assert.equal(flagOnFor(key, { enabled: true, rollout_percent: 100, user_ids: [] }, "u1"), true);

    const b = flagBucket(key, "user-abc");
    assert.ok(b >= 0 && b < 100);
    assert.equal(flagBucket(key, "user-abc"), b); // same user, same answer
    assert.equal(flagOnFor(key, { enabled: true, rollout_percent: b + 1, user_ids: [] }, "user-abc"), true);
    assert.equal(flagOnFor(key, { enabled: true, rollout_percent: b, user_ids: [] }, "user-abc"), false);

    // Roughly the requested share of users
    const on = Array.from({ length: 2000 }, (_, i) => flagOnFor(key, { enabled: true, rollout_percent: 25, user_ids: [] }, `u${i}`)).filter(Boolean);
    assert.ok(on.length > 400 && on.length < 600, String(on.length));
});

test("feature flag lookup fails closed, and env overrides win", async () => {
    const admin = (result) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => result }) }) }) });
    assert.equal(await isFeatureEnabled("x", "u1", admin({ data: null, error: { message: "no table" } })), false);
    assert.equal(await isFeatureEnabled("x", "u1", admin({ data: { enabled: true, rollout_percent: 100, user_ids: [] }, error: null })), true);
    process.env.FEATURE_FLAGS_OFF = "x";
    assert.equal(await isFeatureEnabled("x", "u1", admin({ data: { enabled: true, rollout_percent: 100, user_ids: [] }, error: null })), false);
    delete process.env.FEATURE_FLAGS_OFF;
    process.env.FEATURE_FLAGS_ON = "y";
    assert.equal(await isFeatureEnabled("y", "u1", admin({ data: null, error: null })), true);
    delete process.env.FEATURE_FLAGS_ON;
});

test("outside production, Gmail sends are logged, never sent", async () => {
    assert.equal(gmailTransport(), "log");
    const realFetch = globalThis.fetch;
    globalThis.fetch = () => {
        throw new Error("must not call Gmail");
    };
    try {
        const sent = await sendEmail({ accessToken: "t", from: "me@gmail.com", to: "privacy@acme.com", subject: "s", body: "b" });
        assert.match(sent.id, /^fake-/);
        assert.ok(isFakeThreadId(sent.threadId));
        const reply = await sendEmail({ accessToken: "t", from: "me@gmail.com", to: "privacy@acme.com", subject: "s", body: "b", threadId: "real-thread" });
        assert.equal(reply.threadId, "real-thread");
    } finally {
        globalThis.fetch = realFetch;
    }
});

test("production sends unless GMAIL_TRANSPORT=log", () => {
    process.env.NODE_ENV = "production";
    assert.equal(gmailTransport(), "gmail");
    process.env.GMAIL_TRANSPORT = "log";
    assert.equal(gmailTransport(), "log");
    delete process.env.GMAIL_TRANSPORT;
    process.env.NODE_ENV = "test";
});

test("outside production, Outlook follow-ups are logged, never sent", async () => {
    // token_crypto reads its key on load; nothing is decrypted here
    process.env.TOKEN_ENCRYPTION_KEY ??= Buffer.alloc(32).toString("base64");
    const { sendOutlookFollowUp, getConversation } = await import("../lib/outlook-sender.ts");
    const realFetch = globalThis.fetch;
    globalThis.fetch = () => {
        throw new Error("must not call Microsoft Graph");
    };
    try {
        assert.equal(gmailTransport(), "log");
        const r = await sendOutlookFollowUp("t", { to: "privacy@acme.com", subject: "Re: s", body: "Following up", replyToMessageId: "AAMk" });
        assert.match(r.id, /^fake-/);
        assert.deepEqual(await getConversation("t", "fake-thread-1"), []);
    } finally {
        globalThis.fetch = realFetch;
    }
});

// The app's email gate wrapper (lib/email/gate.ts), unsubscribe tokens and the Resend webhook signature.
// Uses a fake database and a fake transport: nothing is ever sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

process.env.EMAIL_UNSUBSCRIBE_SECRET = "test-secret";
process.env.EMAIL_TRANSPORT = "log";

const { sendEmail } = await import("../lib/email/gate.ts");
const { unsubscribeToken, verifyUnsubscribeToken, unsubscribeLinks } = await import("../lib/email/unsubscribe.ts");
const { signatureValid } = await import("../lib/email/webhook-signature.ts");

const USER = "11111111-1111-1111-1111-111111111111";

/** Fake Supabase client: answers email_gate with `decision`, records every rpc call */
function fakeDb(decision = { allowed: true, reason: null, log_id: "log-1" }, error = null) {
    const calls = [];
    return {
        calls,
        rpc: async (name, args) => {
            calls.push({ name, args });
            if (name === "email_gate") return { data: error ? null : decision, error };
            return { data: null, error: null };
        },
    };
}
function fakeTransport() {
    const sent = [];
    const transport = async (msg) => {
        sent.push(msg);
        return { id: "re_123" };
    };
    return { sent, transport };
}
const html = (url) => ({ subject: "Hi", html: `<p>Hello</p><a href="${url}">Unsubscribe</a>` });

test("nothing is sent when the gate says no", async () => {
    const db = fakeDb({ allowed: false, reason: "opted_out:marketing", log_id: "log-1" });
    const { sent, transport } = fakeTransport();
    const r = await sendEmail({ to: "a@example.com", userId: USER, category: "marketing", type: "t", content: html }, { db, transport });
    assert.deepEqual(r, { sent: false, reason: "opted_out:marketing" });
    assert.equal(sent.length, 0);
    assert.equal(db.calls.filter((c) => c.name === "email_gate_finish").length, 0);
});

test("a database error means no email (fails closed)", async () => {
    const db = fakeDb(undefined, { message: "connection refused" });
    const { sent, transport } = fakeTransport();
    const r = await sendEmail({ to: "a@example.com", userId: USER, category: "essential", type: "t", content: () => ({ subject: "x", text: "y" }) }, { db, transport });
    assert.equal(r.reason, "gate_error");
    assert.equal(sent.length, 0);
});

test("the gate is asked with the right category, type and dedupe key", async () => {
    const db = fakeDb();
    const { transport } = fakeTransport();
    await sendEmail({ to: "a@example.com", userId: USER, category: "digest", type: "weekly-digest", dedupeKey: "k1", content: html }, { db, transport });
    assert.deepEqual(db.calls[0], {
        name: "email_gate",
        args: { p_user_id: USER, p_email: "a@example.com", p_category: "digest", p_email_type: "weekly-digest", p_dedupe_key: "k1", p_claim: true },
    });
});

test("non-essential email carries a one-click unsubscribe link and headers", async () => {
    const db = fakeDb();
    const { sent, transport } = fakeTransport();
    let given;
    const r = await sendEmail({
        to: "a@example.com", userId: USER, category: "notification", type: "t",
        content: (url) => { given = url; return html(url); },
    }, { db, transport });
    assert.equal(r.sent, true);
    assert.match(given, /^https:\/\/ghostsweep\.com\/home\/unsubscribe\?token=/);
    const h = sent[0].headers;
    assert.match(h["List-Unsubscribe"], /^<https:\/\/ghostsweep\.com\/api\/unsubscribe\/one-click\?token=.+>$/);
    assert.equal(h["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
    assert.deepEqual(db.calls.at(-1), { name: "email_gate_finish", args: { p_log_id: "log-1", p_sent: true, p_provider_id: "re_123" } });
});

test("non-essential email without its unsubscribe link is refused", async () => {
    const db = fakeDb();
    const { sent, transport } = fakeTransport();
    const r = await sendEmail({ to: "a@example.com", userId: USER, category: "marketing", type: "t", content: () => ({ subject: "x", html: "<p>no link</p>" }) }, { db, transport });
    assert.equal(r.sent, false);
    assert.equal(sent.length, 0);
    assert.equal(db.calls.at(-1).name, "email_gate_finish");
    assert.equal(db.calls.at(-1).args.p_sent, false);
});

test("without the unsubscribe secret, non-essential email isn't sent at all", async () => {
    const saved = process.env.EMAIL_UNSUBSCRIBE_SECRET;
    delete process.env.EMAIL_UNSUBSCRIBE_SECRET;
    try {
        const db = fakeDb();
        const { sent, transport } = fakeTransport();
        const r = await sendEmail({ to: "a@example.com", userId: USER, category: "digest", type: "t", content: html }, { db, transport });
        assert.equal(r.reason, "no_unsubscribe_secret");
        assert.equal(sent.length, 0);
        assert.equal(db.calls.length, 0);
        // Essential email still goes
        const e = await sendEmail({ to: "a@example.com", userId: USER, category: "essential", type: "t", content: () => ({ subject: "x", text: "y" }) }, { db, transport });
        assert.equal(e.sent, true);
    } finally {
        process.env.EMAIL_UNSUBSCRIBE_SECRET = saved;
    }
});

test("essential email sends without unsubscribe headers", async () => {
    const db = fakeDb();
    const { sent, transport } = fakeTransport();
    const r = await sendEmail({ to: "a@example.com", userId: USER, category: "essential", type: "t", content: () => ({ subject: "x", text: "y" }) }, { db, transport });
    assert.equal(r.sent, true);
    assert.equal(sent[0].headers["List-Unsubscribe"], undefined);
});

test("a provider failure is recorded, which frees the slot for a retry", async () => {
    const db = fakeDb();
    const r = await sendEmail(
        { to: "a@example.com", userId: USER, category: "essential", type: "t", content: () => ({ subject: "x", text: "y" }) },
        { db, transport: async () => { throw new Error("rate limited"); } },
    );
    assert.equal(r.reason, "send_failed");
    assert.deepEqual(db.calls.at(-1).args, { p_log_id: "log-1", p_sent: false, p_error: "rate limited" });
});

test("unsubscribe tokens: users, addresses, tampering, and tokens already sent in emails", () => {
    const secret = "s";
    assert.deepEqual(verifyUnsubscribeToken(unsubscribeToken({ userId: USER }, secret), secret), { userId: USER });
    assert.deepEqual(verifyUnsubscribeToken(unsubscribeToken({ email: "Lead@Example.com" }, secret), secret), { email: "lead@example.com" });
    const t = unsubscribeToken({ userId: USER }, secret);
    assert.equal(verifyUnsubscribeToken(t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"), secret), null);
    assert.equal(verifyUnsubscribeToken(t, "other-secret"), null);
    assert.equal(verifyUnsubscribeToken(`22222222-2222-2222-2222-222222222222.${t.split(".")[1]}`, secret), null);
    // The format the old lib/marketing-email.ts minted
    const legacy = `${USER}.${createHmac("sha256", secret).update(`unsubscribe:${USER}`).digest("base64url")}`;
    assert.deepEqual(verifyUnsubscribeToken(legacy, secret), { userId: USER });
    assert.equal(unsubscribeLinks({ userId: USER }, ""), null); // no secret, no link
});

test("Resend webhook signatures", () => {
    const key = Buffer.from("webhook-key").toString("base64");
    const secret = `whsec_${key}`;
    const now = Date.now();
    const ts = String(Math.floor(now / 1000));
    const body = '{"type":"email.bounced"}';
    const sig = createHmac("sha256", Buffer.from(key, "base64")).update(`msg_1.${ts}.${body}`).digest("base64");
    const h = { id: "msg_1", timestamp: ts, signature: `v1,${sig}` };
    assert.equal(signatureValid(body, h, secret, now), true);
    assert.equal(signatureValid(body + " ", h, secret, now), false);
    assert.equal(signatureValid(body, h, secret, now + 10 * 60 * 1000), false); // replayed too late
    assert.equal(signatureValid(body, { ...h, signature: `v1,bad v1,${sig}` }, secret, now), true); // key rotation
    assert.equal(signatureValid(body, h, undefined, now), false);
});

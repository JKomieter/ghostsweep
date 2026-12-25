// The sign-up address's breach check. Fakes only: nothing here talks to HIBP or Supabase.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { needsSignupCheck, readSignupCheck, runSignupCheck, signupInboxCheck, summarizeExposure } = await import("../lib/signup-breach-check.ts");
const { breachCheckStatus } = await import("../lib/breaches.ts");
const { isSensitiveProfile } = await import("../lib/sensitive-sites.ts");

const NOW = Date.parse("2026-12-25T12:00:00Z");
const ago = (days) => new Date(NOW - days * 864e5).toISOString();
const user = (record, o = {}) => ({ id: "u1", email: "Me@Example.com", email_confirmed_at: ago(40), app_metadata: record ? { signup_breach_check: { email: "me@example.com", ...record } } : {}, ...o });

test("only a confirmed address that no connected inbox covers is checked", () => {
    assert.equal(needsSignupCheck(user(), [], NOW), true);
    assert.equal(needsSignupCheck(user(null, { email_confirmed_at: undefined }), [], NOW), false);
    assert.equal(needsSignupCheck(user(), ["me@example.com"], NOW), false);
    assert.equal(needsSignupCheck(user(), ["other@example.com"], NOW), true);
});

test("re-checked monthly, retried after a failure, never after the user deleted their data", () => {
    assert.equal(needsSignupCheck(user({ status: "ok", at: ago(5) }), [], NOW), false);
    assert.equal(needsSignupCheck(user({ status: "ok", at: ago(31) }), [], NOW), true);
    assert.equal(needsSignupCheck(user({ status: "failed", at: ago(0) }), [], NOW), false);
    assert.equal(needsSignupCheck(user({ status: "failed", at: ago(1) }), [], NOW), true);
    assert.equal(needsSignupCheck(user({ status: "cleared", at: ago(400) }), [], NOW), false);
    // A new address starts again
    assert.equal(readSignupCheck(user({ status: "ok", at: ago(1), email: "old@example.com" })), null);
});

function fakeAdmin(stored = []) {
    const saved = { email_breaches: [], added: [], record: null };
    const admin = {
        from: (table) => {
            let name;
            const q = {
                select: () => q, order: () => q,
                eq: (_c, v) => ((name = v), q),
                limit: async () => ({ data: stored.filter((b) => b.name === name).slice(0, 1), error: null }),
                upsert: async (rows) => {
                    if (table === "breaches") for (const r of rows) { saved.added.push(r); stored.push({ id: `new-${r.name}`, name: r.name }); }
                    else saved.email_breaches.push(...rows);
                    return { error: null };
                },
            };
            return q;
        },
        auth: { admin: { updateUserById: async (_id, u) => ((saved.record = u.app_metadata.signup_breach_check), { error: null }) } },
    };
    return { admin, saved };
}
const hibp = (status, body, headers = {}) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
const opts = (...answers) => ({ apiKey: "k", sleep: async () => {}, fetchImpl: async () => answers.shift() });

test("found breaches are saved once each, reusing the stored copy", async () => {
    const { admin, saved } = fakeAdmin([{ id: "copy-1", name: "ComboList" }, { id: "copy-2", name: "ComboList" }]);
    assert.equal(await runSignupCheck(admin, user(), opts(hibp(200, [{ Name: "ComboList" }, { Name: "Shop", Domain: "shop.com" }]))), true);
    assert.deepEqual(saved.added.map((r) => [r.name, r.domain]), [["Shop", "shop.com"]]);
    assert.deepEqual(saved.email_breaches.map((r) => [r.user_id, r.email, r.breach_id]), [["u1", "me@example.com", "copy-1"], ["u1", "me@example.com", "new-Shop"]]);
    assert.equal(saved.record.status, "ok");
});

test("no breaches is only ever a 404; anything else is recorded as a failure", async () => {
    let f = fakeAdmin();
    await runSignupCheck(f.admin, user(), opts(hibp(404)));
    assert.equal(f.saved.record.status, "ok");

    for (const answers of [[hibp(401)], [hibp(503)], [hibp(200, { oops: true })], [hibp(429, {}, { "retry-after": "60" })]]) {
        f = fakeAdmin();
        assert.equal(await runSignupCheck(f.admin, user({ status: "ok", at: ago(31) }), opts(...answers)), false);
        assert.equal(f.saved.record.status, "failed");
        assert.equal(f.saved.record.okAt, ago(31), "remembers the last good check");
        const check = signupInboxCheck({ ...user(), app_metadata: { signup_breach_check: f.saved.record } });
        assert.equal(breachCheckStatus([check]).state, "failed");
    }
    // A short wait asked for by HIBP is respected, then it carries on
    f = fakeAdmin();
    assert.equal(await runSignupCheck(f.admin, user(), opts(hibp(429, {}, { "retry-after": "2" }), hibp(404))), true);
});

test("the card counts sensitive breaches without naming them, and only names sites with a password to change", () => {
    const b = (name, o) => ({ name, domain: `${name}.com`, breach_date: "2020-01-01", data_classes: ["Email addresses"], is_sensitive: false, raw: null, ...o });
    const s = summarizeExposure([
        b("old", { breach_date: "2012-01-01", data_classes: ["Passwords"] }),
        b("new", { breach_date: "2024-01-01" }),
        b("private", { is_sensitive: true, data_classes: ["Passwords"] }),
        b("combo", { domain: null, data_classes: ["Passwords"], breach_date: "2019-01-01" }),
        b("hints", { data_classes: ["Password hints"] }),
    ]);
    assert.equal(s.total, 5);
    assert.equal(s.sensitive, 1);
    assert.equal(s.withPassword, 3);
    assert.deepEqual(s.passwordSites, ["old"]);
    assert.equal(s.breaches[0].name, "new");
    assert.ok(!JSON.stringify(s).includes("private"));
});

test("adult and dating matches are recognised, and lookalikes aren't", () => {
    assert.equal(isSensitiveProfile("https://www.xvideos.com/profiles/a"), true);
    assert.equal(isSensitiveProfile("https://notxvideos.com/a"), false);
});

test("deleting scanned data also deletes address breaches and stops the automatic check", () => {
    const route = readFileSync(new URL("../app/api/delete_sweep_data/route.ts", import.meta.url), "utf8");
    assert.match(route, /from\("email_breaches"\)/);
    assert.match(route, /status: "cleared"/);
});

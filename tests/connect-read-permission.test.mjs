// People can finish Google's or Microsoft's sign-in without allowing us to read their email. We used to save
// that inbox and say "connected", and every scan then failed with "your access has expired".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const { GMAIL_READ_SCOPES, GMAIL_READ, grantsGmailRead } = await import("../utils/google-oauth.ts");
const { grantsMailRead } = await import("../utils/microsoft-oauth.ts");
const { connectInboxUrl, isMissingReadPermission, providerFromScanError } = await import("../lib/connect-inbox.ts");

const ROOT = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), "utf8");
const DASHBOARD = "app/(protected)/dashboard/";

test("Gmail counts as readable only when Google returns gmail.readonly", () => {
    assert.equal(grantsGmailRead(GMAIL_READ_SCOPES.join(" ")), true);
    assert.equal(grantsGmailRead("openid https://www.googleapis.com/auth/userinfo.email"), false);
    assert.equal(grantsGmailRead(`${GMAIL_READ}.other openid`), false);
    // RFC 6749: a response without a scope granted everything asked for
    assert.equal(grantsGmailRead(undefined), true);
});

test("Outlook counts as readable only with Mail.Read, as a short name or a full URL", () => {
    assert.equal(grantsMailRead("openid User.Read Mail.Read"), true);
    assert.equal(grantsMailRead("https://graph.microsoft.com/Mail.Read"), true);
    assert.equal(grantsMailRead("Mail.ReadWrite"), true);
    assert.equal(grantsMailRead("openid email User.Read"), false);
    assert.equal(grantsMailRead("Mail.ReadBasic User.Read"), false);
    assert.equal(grantsMailRead(undefined), true);
});

for (const [provider, path, check] of [
    ["gmail", "app/api/google/oauth/callback/route.ts", "grantsGmailRead"],
    ["outlook", "app/api/microsoft/oauth/callback/route.ts", "grantsMailRead"],
]) {
    test(`${provider}: without the read permission nothing is saved and the user is told`, () => {
        const src = read(path);
        const guard = src.indexOf(`if (!${check}(tokens.scope) && !(sendFlow && existingAccount))`);
        assert.ok(guard > 0, "the callback checks the read permission");
        assert.match(src.slice(guard, guard + 250), new RegExp(`connectInboxUrl\\(["']${provider}["'], ["']missing["']\\)`));
        for (const write of [".insert(", ".update("]) assert.ok(src.indexOf(write) > guard, `${write} comes after the check`);
        assert.match(src, new RegExp(`connectInboxUrl\\(["']${provider}["'], ["']denied["']\\)`));
    });
}

test("every connect button shows the permission page before Google's or Microsoft's screen", () => {
    const files = readdirSync(new URL(DASHBOARD, ROOT), { recursive: true }).filter((f) => /\.tsx?$/.test(f));
    assert.ok(files.length > 10);
    for (const f of files) {
        if (f === "connect/page.tsx") continue;
        const code = read(DASHBOARD + f).replace(/^\s*\/\/.*$/gm, "");
        assert.doesNotMatch(code, /\/api\/(google\/oauth\/start|microsoft\/(oauth|authorize))/, f);
    }
    const page = read(`${DASHBOARD}connect/page.tsx`);
    assert.match(page, /\/api\/google\/oauth\/start/);
    assert.match(page, /"\/api\/microsoft\/oauth"/);
});

test("connect links carry the provider and what went wrong", () => {
    assert.equal(connectInboxUrl("gmail"), "/dashboard/connect?provider=gmail");
    assert.equal(connectInboxUrl("outlook", "missing"), "/dashboard/connect?provider=outlook&problem=missing");
});

test("a scan that was never allowed to read isn't described as expired access", () => {
    const missing = "The app doesn't have permission to access your Gmail. Please check your email provider's app permissions and reconnect.";
    const expired = "Your Outlook connection has expired. Please reconnect your Outlook account from your dashboard.";
    assert.equal(isMissingReadPermission(missing), true);
    assert.equal(isMissingReadPermission(expired), false);
    assert.equal(isMissingReadPermission(null), false);
    assert.equal(providerFromScanError(missing), "gmail");
    assert.equal(providerFromScanError(expired), "outlook");
});

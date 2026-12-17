// Outlook sending for deletion requests: the send permission (Mail.Send) is asked for separately from the
// normal read-only connect, and the callback only records it when Microsoft actually granted it.
import { test } from "node:test";
import assert from "node:assert/strict";

const { MICROSOFT_READ_SCOPE, MICROSOFT_SEND_SCOPE, allowOutlookSendUrl, grantsMailSend, safeReturnTo } = await import(
    "../utils/microsoft-oauth.ts"
);

test("the normal Outlook connect stays read-only; only the send flow adds Mail.Send", () => {
    assert.doesNotMatch(MICROSOFT_READ_SCOPE, /Mail\.Send/);
    assert.match(MICROSOFT_READ_SCOPE, /Mail\.Read/);
    assert.deepEqual(MICROSOFT_SEND_SCOPE.split(" ").filter((s) => !MICROSOFT_READ_SCOPE.split(" ").includes(s)), ["Mail.Send"]);
});

test("Mail.Send counts as granted only when Microsoft returns it", () => {
    assert.equal(grantsMailSend("openid profile email https://graph.microsoft.com/Mail.Read https://graph.microsoft.com/Mail.Send"), true);
    assert.equal(grantsMailSend("Mail.Read Mail.Send User.Read"), true);
    assert.equal(grantsMailSend("https://graph.microsoft.com/Mail.Read https://graph.microsoft.com/Mail.Send.Shared"), false);
    assert.equal(grantsMailSend("https://graph.microsoft.com/Mail.Read"), false);
    assert.equal(grantsMailSend(undefined), false);
});

test("the send flow only ever returns to a page on this site", () => {
    assert.equal(safeReturnTo("/dashboard/accounts?id=1"), "/dashboard/accounts?id=1");
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "", null, "/x\r\nSet-Cookie: a=b"]) {
        assert.equal(safeReturnTo(bad), "/dashboard");
    }
});

test("the dashboard's link starts the send flow for that address", () => {
    const url = new URL(allowOutlookSendUrl("me@outlook.com", "/dashboard"), "https://www.ghostsweep.com");
    assert.equal(url.pathname, "/api/microsoft/oauth");
    assert.equal(url.searchParams.get("purpose"), "send");
    assert.equal(url.searchParams.get("login_hint"), "me@outlook.com");
    assert.equal(url.searchParams.get("return_to"), "/dashboard");
});

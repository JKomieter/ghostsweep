// Gmail send access (beta bug list item 7): connecting Gmail asks to read only. gmail.send is asked for
// at the first deletion request sent from Gmail, like Outlook, and recorded only when Google grants it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { GMAIL_READ_SCOPES, GMAIL_SEND_SCOPES, GMAIL_SEND, allowGmailSendUrl, grantsGmailSend } = await import("../utils/google-oauth.ts");

test("connecting Gmail doesn't ask for send access; only the send flow adds gmail.send", () => {
    assert.ok(!GMAIL_READ_SCOPES.some((s) => /gmail\.send/.test(s)));
    assert.ok(GMAIL_READ_SCOPES.includes("https://www.googleapis.com/auth/gmail.readonly"));
    assert.deepEqual(GMAIL_SEND_SCOPES.filter((s) => !GMAIL_READ_SCOPES.includes(s)), [GMAIL_SEND]);
});

test("the connect route uses the read-only scopes unless ?purpose=send", () => {
    const src = readFileSync(new URL("../app/api/google/oauth/start/route.ts", import.meta.url), "utf8");
    assert.match(src, /scope: sending \? GMAIL_SEND_SCOPES : GMAIL_READ_SCOPES/);
    assert.doesNotMatch(src, /"https:\/\/www\.googleapis\.com\/auth\/gmail\.send"/);
});

test("gmail.send counts as granted only when Google returns it", () => {
    assert.equal(grantsGmailSend(`openid https://www.googleapis.com/auth/gmail.readonly ${GMAIL_SEND}`), true);
    assert.equal(grantsGmailSend("openid https://www.googleapis.com/auth/gmail.readonly"), false);
    assert.equal(grantsGmailSend(undefined), false);
});

test("the send button's link starts the Gmail send flow for that address", () => {
    const url = new URL(allowGmailSendUrl("me@gmail.com", "/dashboard/accounts?id=1"), "https://www.ghostsweep.com");
    assert.equal(url.pathname, "/api/google/oauth/start");
    assert.equal(url.searchParams.get("purpose"), "send");
    assert.equal(url.searchParams.get("login_hint"), "me@gmail.com");
    assert.equal(url.searchParams.get("return_to"), "/dashboard/accounts?id=1");
});

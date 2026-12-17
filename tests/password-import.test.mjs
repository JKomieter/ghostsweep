// Password manager import: the parsers for each manager's export, the domain rules, and how imported
// accounts (no mailbox of their own) can still get a deletion request.
import { test } from "node:test";
import assert from "node:assert/strict";

const { parseVaultExport, parseCsv, siteDomain, isImportableDomain, emailUsername, nameFromDomain, ImportError, MAX_IMPORT_ENTRIES } =
    await import("../lib/password-import.ts");
const { toCandidate, senderProviderFor, requestSenderProvider } = await import("../lib/deletion-requests-v2.ts");

const byDomain = (r) => Object.fromEntries(r.entries.map((e) => [e.domain, e.email]));

test("siteDomain: the registrable domain of public websites only", () => {
    assert.equal(siteDomain("https://accounts.google.com/signin?x=1"), "google.com");
    assert.equal(siteDomain("www.amazon.co.uk"), "amazon.co.uk");
    assert.equal(siteDomain("HTTP://Login.Example-Shop.com:8443/"), "example-shop.com");
    for (const bad of [
        "",
        null,
        "androidapp://com.spotify.music",
        "iosapp://123",
        "ftp://files.acme.com",
        "http://sn", // LastPass secure notes
        "https://192.168.1.1",
        "http://localhost:3000",
        "https://nas.local",
        "https://router.lan",
        "https://intranet.corp",
        "https://home.arpa",
    ]) {
        assert.equal(siteDomain(bad), null, String(bad));
    }
});

test("isImportableDomain: the server accepts exactly what siteDomain produces", () => {
    assert.equal(isImportableDomain("google.com"), true);
    assert.equal(isImportableDomain("amazon.co.uk"), true);
    assert.equal(isImportableDomain("accounts.google.com"), false);
    assert.equal(isImportableDomain("192.168.1.1"), false);
    assert.equal(isImportableDomain("nas.local"), false);
    assert.equal(isImportableDomain(""), false);
    assert.equal(isImportableDomain(42), false);
});

test("emailUsername keeps only email addresses", () => {
    assert.equal(emailUsername("  Me@Example.com "), "me@example.com");
    assert.equal(emailUsername("joel_k"), null);
    assert.equal(emailUsername(""), null);
    assert.equal(emailUsername(null), null);
});

test("nameFromDomain gives a readable name", () => {
    assert.ok(nameFromDomain("netflix.com").toLowerCase().startsWith("netflix"));
});

test("parseCsv handles quotes, escaped quotes, commas and newlines in fields", () => {
    const rows = parseCsv('\uFEFFa,b,c\r\n"x, y","say ""hi""","line1\nline2"\n\n');
    assert.deepEqual(rows, [["a", "b", "c"], ["x, y", 'say "hi"', "line1\nline2"]]);
});

test("Bitwarden / Vaultwarden JSON: logins only, several sites per login, no secrets kept", () => {
    const json = JSON.stringify({
        encrypted: false,
        items: [
            { type: 1, login: { username: "me@mail.com", password: "hunter2", uris: [{ uri: "https://www.netflix.com/login" }, { uri: "https://netflix.ca" }] } },
            { type: 1, login: { username: "joel", password: "x", uris: [{ uri: "https://github.com" }] } },
            { type: 1, login: { username: "a@b.com", uris: [{ uri: "androidapp://com.x" }] } },
            { type: 2, notes: "secure note", secureNote: { type: 0 } },
            { type: 3, card: { number: "4111111111111111" } },
        ],
    });
    const r = parseVaultExport(json);
    assert.equal(r.format, "bitwarden_json");
    assert.equal(r.logins, 3);
    assert.equal(r.skipped, 1);
    assert.deepEqual(byDomain(r), { "netflix.com": "me@mail.com", "netflix.ca": "me@mail.com", "github.com": null });
    const out = JSON.stringify(r);
    assert.ok(!out.includes("hunter2") && !out.includes("4111") && !out.includes("joel"));
});

test("encrypted Bitwarden exports are refused with a clear message", () => {
    assert.throws(
        () => parseVaultExport(JSON.stringify({ encrypted: true, passwordProtected: true, data: "..." })),
        (e) => e instanceof ImportError && e.code === "ENCRYPTED",
    );
    assert.throws(() => parseVaultExport("{not json"), (e) => e instanceof ImportError && e.code === "UNREADABLE");
});

const CSVS = {
    bitwarden:
        "folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n" +
        ',,login,Netflix,,,0,"https://netflix.com,https://netflix.ca",me@mail.com,pw,\n' +
        ",,note,My note,secret stuff,,0,,,,\n" +
        ",,login,GitHub,,,0,https://github.com,joel,pw,\n",
    onePassword: "Title,Url,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes\nNetflix,https://netflix.com,me@mail.com,pw,,false,false,,\nGitHub,github.com,joel,pw,,false,false,,\n",
    lastPass: "url,username,password,totp,extra,name,grouping,fav\nhttps://netflix.com,me@mail.com,pw,,,Netflix,,0\nhttp://sn,,,,note text,Note,,0\nhttps://github.com,joel,pw,,,GitHub,,0\n",
    chrome: "name,url,username,password,note\nnetflix.com,https://www.netflix.com/login,me@mail.com,pw,\ngithub.com,https://github.com/session,joel,pw,\n",
    firefox:
        '"url","username","password","httpRealm","formActionOrigin","guid","timeCreated","timeLastUsed","timePasswordChanged"\n' +
        '"https://www.netflix.com","me@mail.com","pw",,"https://www.netflix.com","{1}","1","1","1"\n' +
        '"https://github.com","joel","pw",,"https://github.com","{2}","1","1","1"\n',
    safari: "Title,URL,Username,Password,Notes,OTPAuth\nnetflix.com (me@mail.com),https://netflix.com/,me@mail.com,pw,,\ngithub.com (joel),https://github.com/,joel,pw,,\n",
};

for (const [name, csv] of Object.entries(CSVS)) {
    test(`${name} CSV: websites and email usernames, nothing else`, () => {
        const r = parseVaultExport(csv);
        assert.equal(r.format, "csv");
        assert.equal(byDomain(r)["netflix.com"], "me@mail.com");
        assert.equal(byDomain(r)["github.com"], null);
        assert.ok(!JSON.stringify(r).includes("pw"));
    });
}

test("Bitwarden CSV skips notes and splits several sites in one cell", () => {
    const r = parseVaultExport(CSVS.bitwarden);
    assert.equal(r.logins, 2);
    assert.deepEqual(Object.keys(byDomain(r)).sort(), ["github.com", "netflix.ca", "netflix.com"]);
});

test("one entry per domain, keeping an email username when any login has one", () => {
    const r = parseVaultExport("url,username\nhttps://shop.com,someuser\nhttps://www.shop.com,me@mail.com\nhttps://m.shop.com,other@mail.com\n");
    assert.deepEqual(r.entries, [{ domain: "shop.com", email: "me@mail.com" }]);
    assert.equal(r.logins, 3);
});

test("CSV without a website column, or with no logins, is refused", () => {
    assert.throws(() => parseVaultExport("name,password\nx,y\n"), (e) => e instanceof ImportError && e.code === "NO_URL_COLUMN");
    assert.throws(() => parseVaultExport(""), (e) => e instanceof ImportError && e.code === "EMPTY");
    assert.throws(() => parseVaultExport("url,username\n"), (e) => e instanceof ImportError && e.code === "EMPTY");
});

test("big vaults are capped", () => {
    const rows = Array.from({ length: MAX_IMPORT_ENTRIES + 10 }, (_, i) => `https://site${i}.com,`).join("\n");
    assert.equal(parseVaultExport(`url,username\n${rows}`).entries.length, MAX_IMPORT_ENTRIES);
});

// ─── Deletion requests for imported accounts ───────────────────

const imported = (over = {}) => ({
    id: "us-9",
    service_id: "svc-9",
    email: "me@gmail.com",
    email_provider: null,
    last_seen_at: null,
    services: {
        id: "svc-9",
        name: "Acme",
        domain: "acme.com",
        category: "Other",
        logo_url: null,
        service_deletion_playbooks: { deletion_email: "privacy@acme.com", verified_at: null, email_status: "unchecked" },
    },
    ...over,
});
const senders = new Map([
    ["me@gmail.com", { provider: "gmail", canSend: true }],
    ["me@outlook.com", { provider: "outlook", canSend: true }],
    ["readonly@outlook.com", { provider: "outlook", canSend: false }],
]);

test("imported account: sends from the connected mailbox with the same address", () => {
    const gmail = toCandidate(imported(), senders, null);
    assert.equal(gmail.eligible, true);
    assert.equal(gmail.sender_provider, "gmail");

    const outlook = toCandidate(imported({ email: "Me@Outlook.com" }), senders, null);
    assert.equal(outlook.eligible, true);
    assert.equal(outlook.sender_provider, "outlook");

    assert.equal(toCandidate(imported({ email: "readonly@outlook.com" }), senders, null).code, "OUTLOOK_SEND_NOT_ALLOWED");
    assert.equal(toCandidate(imported({ email: "me@yahoo.com" }), senders, null).code, "IMPORTED_NO_MAILBOX");
    assert.equal(toCandidate(imported({ email: null }), senders, null).code, "NOT_GMAIL");
});

test("senderProviderFor / requestSenderProvider: the found mailbox first, then the address", () => {
    assert.equal(senderProviderFor("gmail", "me@outlook.com", senders), "gmail");
    assert.equal(senderProviderFor(null, "ME@outlook.com", senders), "outlook");
    assert.equal(senderProviderFor(null, "me@yahoo.com", senders), null);

    const outlookAddresses = new Set(["me@outlook.com"]);
    assert.equal(requestSenderProvider(1, null, "me@outlook.com", outlookAddresses), "gmail");
    assert.equal(requestSenderProvider(2, "outlook", null, new Set()), "outlook");
    assert.equal(requestSenderProvider(2, null, "Me@Outlook.com", outlookAddresses), "outlook");
    assert.equal(requestSenderProvider(2, null, "me@gmail.com", outlookAddresses), "gmail");
});

// A company's Zendesk help desk (acme.zendesk.com) and an app on Firebase (myapp.firebaseapp.com) are
// their own accounts, as in ghostsweep-api's sweeps. Zendesk's own address must never look like the
// company's, or GhostSweep would send the company's deletion request to Zendesk.
import { test } from "node:test";
import assert from "node:assert/strict";

const { emailTrust, canSendTo, registrableDomain } = await import("../lib/playbook-trust.ts");
const { siteDomain, isImportableDomain, nameFromDomain } = await import("../lib/password-import.ts");
const { tenantOf } = await import("../lib/tenant-platforms.ts");

const unverified = (email) => ({ deletion_email: email, verified_at: null, email_status: "unchecked" });

test("Zendesk's address is not a help-desk customer's own address, so it's never auto-sent", () => {
    const trust = emailTrust(unverified("privacy@zendesk.com"), "acme.zendesk.com");
    assert.equal(trust, "unverified");
    assert.equal(canSendTo(trust), false);
    assert.equal(emailTrust(unverified("privacy@acme.zendesk.com"), "acme.zendesk.com"), "on_domain");
});

test("other domains keep their rules", () => {
    assert.equal(registrableDomain("mail.example.co.uk"), "example.co.uk");
    assert.equal(registrableDomain("support.zendesk.com"), "zendesk.com", "Zendesk's own help center");
    assert.equal(emailTrust(unverified("privacy@mail.example.com"), "example.com"), "on_domain");
});

test("password-manager logins on a platform become the customer's account", () => {
    assert.equal(siteDomain("https://acme.zendesk.com/hc/en-us"), "acme.zendesk.com");
    assert.equal(siteDomain("https://studentguided-abed6.firebaseapp.com/login"), "studentguided-abed6.firebaseapp.com");
    assert.equal(siteDomain("https://www.zendesk.com/login"), "zendesk.com");
    assert.equal(isImportableDomain("acme.zendesk.com"), true, "the server accepts what siteDomain produces");
    assert.equal(isImportableDomain("www.zendesk.com"), false);
    assert.equal(nameFromDomain("paperlesspost.zendesk.com"), "Paperlesspost");
});

test("the web list matches the backend's platforms", () => {
    assert.ok(tenantOf("x.zendesk.com") && tenantOf("x.firebaseapp.com"));
    assert.equal(tenantOf("zendesk.com"), null);
});

test("help desks, hosted apps, stores and sites on more platforms are their own accounts", () => {
    assert.equal(emailTrust(unverified("support@freshdesk.com"), "acme.freshdesk.com"), "unverified");
    assert.equal(emailTrust(unverified("privacy@acme.freshdesk.com"), "acme.freshdesk.com"), "on_domain");
    assert.equal(siteDomain("https://kbdfans.myshopify.com/account"), "kbdfans.myshopify.com");
    assert.equal(siteDomain("https://acme.atlassian.net/jira"), "acme.atlassian.net");
    assert.equal(siteDomain("https://tasky.vercel.app/"), "tasky.vercel.app");
    assert.equal(isImportableDomain("tasky.vercel.app"), true);
    assert.equal(nameFromDomain("my-cool-blog.wordpress.com"), "My Cool Blog");
});

test("platforms' own subdomains and language sites stay the platform", () => {
    for (const host of ["support.freshdesk.com", "www.myshopify.com", "status.atlassian.net", "api.vercel.app", "fr.wordpress.com", "en.blogspot.com"]) {
        assert.equal(tenantOf(host), null, host);
    }
    assert.equal(tenantOf("frank.wordpress.com")?.domain, "frank.wordpress.com");
});

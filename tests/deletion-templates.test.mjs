// Deletion request templates: which law a user's request cites, what each email says, and the deadlines.
import { test } from "node:test";
import assert from "node:assert/strict";

const {
    jurisdictionFor,
    buildDeletionEmail,
    buildFollowUpEmail,
    legalDueDate,
    followUpDueDate,
    formatLetterDate,
    JURISDICTION_LABEL,
} = await import("../lib/deletion-request-template.ts");

const base = { serviceName: "Acme", accountEmail: "me@gmail.com", fullName: "Sam Lee" };

test("template follows the user's country and US state; no country means general", () => {
    assert.equal(jurisdictionFor("Germany"), "gdpr");
    assert.equal(jurisdictionFor("Norway"), "gdpr"); // EEA
    assert.equal(jurisdictionFor("United Kingdom"), "uk_gdpr");
    assert.equal(jurisdictionFor("United States", "California"), "ccpa");
    assert.equal(jurisdictionFor("United States", "Texas"), "general");
    assert.equal(jurisdictionFor("United States"), "general");
    assert.equal(jurisdictionFor("Canada"), "canada");
    assert.equal(jurisdictionFor("Japan"), "general");
    assert.equal(jurisdictionFor(null), "general");
    assert.equal(jurisdictionFor(""), "general");
    for (const j of ["gdpr", "uk_gdpr", "ccpa", "canada", "brazil", "india", "general"]) assert.ok(JURISDICTION_LABEL[j]);
});

test("GDPR request cites Article 17 and the one-month deadline", () => {
    const e = buildDeletionEmail({ ...base, country: "France" });
    assert.equal(e.jurisdiction, "gdpr");
    assert.equal(e.templateKey, "initial:gdpr");
    assert.match(e.body, /Article 17/);
    assert.match(e.body, /within one month/);
    assert.match(e.body, /Confirm in writing/);
});

test("CCPA request cites the right to delete and 45 days", () => {
    const e = buildDeletionEmail({ ...base, country: "United States", region: "California" });
    assert.equal(e.templateKey, "initial:ccpa");
    assert.match(e.body, /1798\.105/);
    assert.match(e.body, /45 days/);
    assert.doesNotMatch(e.body, /GDPR/);
});

test("general request is polite, asks for confirmation, and claims no law", () => {
    const e = buildDeletionEmail({ ...base, country: null });
    assert.equal(e.templateKey, "initial:general");
    assert.doesNotMatch(e.body, /GDPR|CCPA|Article/);
    assert.match(e.body, /Confirm in writing/);
    assert.match(e.body, /^Hello Acme team,/);
});

test("the only identifier is the account's email address; the name only signs it", () => {
    const e = buildDeletionEmail({ ...base, country: "Germany" });
    assert.match(e.body, /The email address on the account is: me@gmail\.com/);
    assert.doesNotMatch(e.body, /Name:/);
    assert.ok(e.body.trimEnd().endsWith("Sam Lee"));
    const anon = buildDeletionEmail({ ...base, fullName: null, country: "Germany" });
    assert.ok(anon.body.trimEnd().endsWith("Thank you,"));
});

test("legal deadlines: one calendar month (GDPR), 45 days (CCPA), none otherwise", () => {
    const iso = (d) => d?.toISOString() ?? null;
    assert.equal(iso(legalDueDate("gdpr", new Date("2027-01-31T10:00:00Z"))), "2027-02-28T10:00:00.000Z"); // month end clamps
    assert.equal(iso(legalDueDate("uk_gdpr", new Date("2026-12-15T09:00:00Z"))), "2027-01-15T09:00:00.000Z"); // year rolls over
    assert.equal(iso(legalDueDate("gdpr", new Date("2028-01-31T00:00:00Z"))), "2028-02-29T00:00:00.000Z"); // leap year
    assert.equal(iso(legalDueDate("ccpa", new Date("2026-12-01T00:00:00Z"))), "2027-01-15T00:00:00.000Z");
    assert.equal(legalDueDate("general", new Date()), null);
    assert.equal(legalDueDate("canada", new Date()), null);
});

test("the follow-up is due at the legal deadline, or 30 days after sending without one", () => {
    const sent = new Date("2026-12-01T00:00:00Z");
    assert.equal(followUpDueDate(sent, null).toISOString(), "2026-12-31T00:00:00.000Z");
    const due = new Date("2027-01-01T00:00:00Z");
    assert.equal(followUpDueDate(sent, due).toISOString(), due.toISOString());
});

test("follow-up cites the original date and the legal deadline", () => {
    const sentAt = new Date("2026-11-01T12:00:00Z");
    const legalDueAt = legalDueDate("gdpr", sentAt);
    const passed = buildFollowUpEmail({ ...base, country: "Ireland", sentAt, legalDueAt, now: new Date("2026-12-05T00:00:00Z") });
    assert.equal(passed.templateKey, "follow_up:gdpr");
    assert.match(passed.body, /my request of 1 November 2026/);
    assert.match(passed.body, /you were required to respond by 1 December 2026\. That deadline has passed\./);
    assert.match(passed.body, /me@gmail\.com/);

    const early = buildFollowUpEmail({ ...base, country: "Ireland", sentAt, legalDueAt, now: new Date("2026-11-20T00:00:00Z") });
    assert.match(early.body, /you are required to respond by 1 December 2026\./);
});

test("follow-up uses the jurisdiction recorded on the request, even if the user moved", () => {
    const sentAt = new Date("2026-10-01T00:00:00Z");
    const f = buildFollowUpEmail({ ...base, country: "Germany", jurisdiction: "ccpa", sentAt, legalDueAt: legalDueDate("ccpa", sentAt) });
    assert.equal(f.templateKey, "follow_up:ccpa");
    assert.match(f.body, /CCPA/);
    const general = buildFollowUpEmail({ ...base, country: null, sentAt, legalDueAt: null });
    assert.doesNotMatch(general.body, /required to respond/);
});

test("letter dates read the same in every locale", () => {
    assert.equal(formatLetterDate(new Date("2026-12-17T23:30:00Z")), "17 December 2026");
});

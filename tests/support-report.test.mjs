// User reports are also emailed to the support inbox, with Reply-To set to the user.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { supportReportEmail, SUPPORT_INBOX } = await import("../lib/support-report.ts");

test("a report goes to support, replies go to the user, plain text only", () => {
    const e = supportReportEmail({ userId: "u1", email: "user@example.com", issueType: "Bug\nreport", summary: "  The scan never finished.  " });
    assert.equal(e.to, SUPPORT_INBOX);
    assert.equal(SUPPORT_INBOX, "support@ghostsweep.com");
    assert.equal(e.replyTo, "user@example.com");
    assert.equal(e.category, "essential");
    const c = e.content(null);
    assert.equal(c.subject, "[GhostSweep report] Bug report");
    assert.equal(c.html, undefined);
    assert.match(c.text, /The scan never finished\.$/);
});

test("the report route sends the email after saving the report", () => {
    const src = readFileSync(new URL("../app/api/support/report/route.ts", import.meta.url), "utf8");
    assert.ok(src.indexOf('from("reports")') < src.indexOf("sendEmail(supportReportEmail("));
});

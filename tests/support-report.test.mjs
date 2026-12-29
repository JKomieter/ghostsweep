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

// Deleting an account used to delete its reports too, so what went wrong was lost.
const { anonymiseReports, withoutAddress } = await import("../lib/anonymise-reports.ts");

function fakeAdmin(rows, updateError = null) {
    return {
        from: () => ({
            select: () => ({ eq: async (_c, id) => ({ data: rows.filter((r) => r.user_id === id), error: null }) }),
            update: (values) => ({ eq: async (_c, id) => { if (!updateError) Object.assign(rows.find((r) => r.id === id), values); return { error: updateError }; } }),
        }),
    };
}

test("a leaver's reports stay, without who sent them; nobody else's change", async () => {
    const rows = [
        { id: 1, user_id: "u1", email: "me@example.com", summary: "Cannot delete my account, I'm Me@Example.com" },
        { id: 2, user_id: "u2", email: "you@example.com", summary: "Scan stuck" },
    ];
    await anonymiseReports(fakeAdmin(rows), { id: "u1", email: "me@example.com" });
    assert.deepEqual(rows[0], { id: 1, user_id: null, email: null, summary: "Cannot delete my account, I'm [email removed]" });
    assert.equal(rows[1].email, "you@example.com");
    assert.equal(withoutAddress("a.b@example.com", "axb@example.com"), "a.b@example.com");
});

test("a problem with the reports never stops the account being deleted", async () => {
    await anonymiseReports(fakeAdmin([{ id: 1, user_id: "u1", summary: "x" }], { message: "nope" }), { id: "u1" });
    const src = readFileSync(new URL("../app/api/account/delete/route.ts", import.meta.url), "utf8");
    assert.ok(src.indexOf("await anonymiseReports(") < src.indexOf('functions.invoke("delete-user"'));
});

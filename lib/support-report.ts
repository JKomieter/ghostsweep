// A user's support report (/support/report) is saved in `reports` and also emailed to our support
// inbox, so it's seen right away. Reply-To is the user, so answering is one click. Plain text only:
// the summary is whatever the user typed.
import type { GatedEmail } from "@/lib/email/gate";

export const SUPPORT_INBOX = "support@ghostsweep.com";

export function supportReportEmail(r: { userId: string; email: string | null | undefined; issueType: string; summary: string }): GatedEmail {
    const issue = r.issueType.replace(/[\r\n]+/g, " ").trim().slice(0, 100);
    return {
        to: SUPPORT_INBOX,
        userId: null,
        category: "essential",
        type: "support-report",
        ...(r.email ? { replyTo: r.email } : {}),
        content: () => ({
            subject: `[GhostSweep report] ${issue}`,
            text: [
                `Issue: ${issue}`,
                `From: ${r.email ?? "unknown"}`,
                `User ID: ${r.userId}`,
                "",
                r.summary.trim(),
            ].join("\n"),
        }),
    };
}

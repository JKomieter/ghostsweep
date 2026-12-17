// Header values can contain data from untrusted sources (e.g. service names or contact addresses
// extracted from emails). Removing CR/LF prevents header injection (e.g. smuggling in a Bcc: line).
function headerValue(value: string): string {
    return value.replace(/[\r\n]+/g, " ").trim();
}

// RFC 2047 encoding so non-ASCII subjects (accents, emoji) survive intact
function encodeSubject(subject: string): string {
    const clean = headerValue(subject);
    return /^[\x20-\x7e]*$/.test(clean)
        ? clean
        : `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

function makeRawEmail(opts: {
    from: string;
    to: string;
    subject: string;
    body: string;
    inReplyTo?: string;
    references?: string;
}) {
    // Minimal RFC 2822 email. In-Reply-To/References (plus a matching subject) keep replies in the thread.
    const lines = [
        `From: ${headerValue(opts.from)}`,
        `To: ${headerValue(opts.to)}`,
        `Subject: ${encodeSubject(opts.subject)}`,
        ...(opts.inReplyTo ? [`In-Reply-To: ${headerValue(opts.inReplyTo)}`] : []),
        ...(opts.references ? [`References: ${headerValue(opts.references)}`] : []),
        "MIME-Version: 1.0",
        'Content-Type: text/plain; charset="UTF-8"',
        // 8bit: bodies can contain non-ASCII (names, "§" in the US legal wording)
        "Content-Transfer-Encoding: 8bit",
        "",
        opts.body,
    ];
    const msg = lines.join("\r\n");

    // Gmail expects base64url
    const b64 = Buffer.from(msg, "utf8").toString("base64");
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}


/**
 * "log" sends nothing and returns fake ids (development and tests); "gmail" really sends.
 * GMAIL_TRANSPORT picks one; unset, only production sends. Mirrors ghostsweep-api src/utils/gmail.ts.
 */
export function gmailTransport(): "gmail" | "log" {
    const v = process.env.GMAIL_TRANSPORT;
    if (v === "log" || v === "gmail") return v;
    return process.env.NODE_ENV === "production" ? "gmail" : "log";
}

/** Thread ids the fake sender makes up: there's no such thread in Gmail to read. */
export function isFakeThreadId(threadId: string | null | undefined): boolean {
    return !!threadId?.startsWith("fake-");
}

/** Gmail API rejected the send. 401/403 mean the token was revoked or lacks the gmail.send scope. */
export class GmailSendError extends Error {
    // A plain field, not a constructor parameter property, so tests can load this file (Node type stripping)
    status: number;
    constructor(status: number, message: string) {
        super(message);
        this.status = status;
        this.name = "GmailSendError";
    }
}

export default async function sendEmail({
    accessToken,
    from,
    to,
    subject,
    body,
    threadId,
    inReplyTo,
    references,
}: {
    accessToken: string;
    from: string;
    to: string;
    subject: string;
    body: string;
    threadId?: string;
    inReplyTo?: string;
    references?: string;
}): Promise<{ id: string; threadId: string }> {
    if (gmailTransport() === "log") {
        const id = `fake-${crypto.randomUUID()}`;
        console.log(`[gmail:log] Not sent (GMAIL_TRANSPORT=log). From ${from} to ${to}: "${subject}" (${body.length} chars)`);
        return { id, threadId: threadId ?? `fake-thread-${crypto.randomUUID()}` };
    }

    const raw = makeRawEmail({ from, to, subject, body, inReplyTo, references });

    const sendRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            raw,
            ...(threadId ? { threadId } : {}), // Include threadId if provided
        }),
    });

    if (!sendRes.ok) {
        console.error("Failed to send email:", await sendRes.text());
        throw new GmailSendError(sendRes.status, `Failed to send email: ${sendRes.status} ${sendRes.statusText}`);
    }

    const data = await sendRes.json();
    console.log("Email sent successfully:", data);
    return data;
}
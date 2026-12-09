// Signed unsubscribe links. Server-only.
//
// A token names either a user ("<uuid>.<sig>") or, for someone without an account (a teaser-scan
// recipient), an address ("e.<base64url(address)>.<sig>"). The signature is
// base64url(HMAC-SHA256(EMAIL_UNSUBSCRIBE_SECRET, "unsubscribe:" + subject)), so tokens already sent in
// emails keep working. ghostsweep-api (src/email/unsubscribe.ts) and ghostsweep-orchestration
// (src/email-gate.ts) mint the same tokens: change all three together.
import { createHmac, timingSafeEqual } from "crypto";
import { SITE_URL } from "@/lib/share";

export type UnsubscribeSubject = { userId: string } | { email: string };

function sign(secret: string, subject: string): string {
    return createHmac("sha256", secret).update(`unsubscribe:${subject}`).digest("base64url");
}

function subjectOf(s: UnsubscribeSubject): string {
    return "userId" in s ? s.userId : `e.${Buffer.from(s.email.trim().toLowerCase(), "utf8").toString("base64url")}`;
}

/** Token for an unsubscribe link, or null if the signing secret isn't configured. */
export function unsubscribeToken(s: UnsubscribeSubject, secret = process.env.EMAIL_UNSUBSCRIBE_SECRET): string | null {
    if (!secret) return null;
    const subject = subjectOf(s);
    return `${subject}.${sign(secret, subject)}`;
}

/** Who a valid token belongs to, or null for a missing, tampered or forged token. */
export function verifyUnsubscribeToken(
    token: string | null | undefined,
    secret = process.env.EMAIL_UNSUBSCRIBE_SECRET,
): UnsubscribeSubject | null {
    if (!secret || !token) return null;
    const dot = token.lastIndexOf(".");
    if (dot <= 0) return null;
    const subject = token.slice(0, dot);
    const given = Buffer.from(token.slice(dot + 1));
    const expected = Buffer.from(sign(secret, subject));
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    if (subject.startsWith("e.")) {
        const email = Buffer.from(subject.slice(2), "base64url").toString("utf8");
        return email.includes("@") ? { email } : null;
    }
    return { userId: subject };
}

/**
 * The unsubscribe page plus RFC 8058 headers (Gmail's and Outlook's built-in one-click "Unsubscribe").
 * Null when the secret isn't set: non-essential email must not be sent without a working opt-out.
 */
export function unsubscribeLinks(
    s: UnsubscribeSubject,
    secret = process.env.EMAIL_UNSUBSCRIBE_SECRET,
): { pageUrl: string; headers: Record<string, string> } | null {
    const token = unsubscribeToken(s, secret);
    if (!token) return null;
    const t = encodeURIComponent(token);
    return {
        pageUrl: `${SITE_URL}/home/unsubscribe?token=${t}`,
        headers: {
            "List-Unsubscribe": `<${SITE_URL}/api/unsubscribe/one-click?token=${t}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
    };
}

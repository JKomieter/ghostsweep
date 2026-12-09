// The only way this app sends email. Server-only.
//
// Every email goes through sendEmail(), which asks the database gate (public.email_gate, see
// supabase/migrations/20261213000000_email_gate.sql) first: the user exists and isn't deleted, their
// preferences for the category, the suppression list and the frequency cap. Non-essential email gets a
// signed unsubscribe link and the List-Unsubscribe / List-Unsubscribe-Post headers, and isn't sent at
// all without them. ESLint (eslint.config.mjs) blocks the Resend SDK anywhere else.
//
// EMAIL_TRANSPORT=log sends nothing: it logs what would have gone out (use it in development and tests).
import { Resend } from "resend";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { unsubscribeLinks } from "@/lib/email/unsubscribe";

export type EmailCategory = "essential" | "alert" | "notification" | "digest" | "marketing";

type Content =
    | { subject: string; html?: string; text?: string }
    | { template: { id: string; variables?: Record<string, string | number> } };

export type GatedEmail = {
    to: string;
    /** The account this email is about. Null only for people without an account and internal alerts. */
    userId: string | null;
    category: EmailCategory;
    /** Short stable name, e.g. "waitlist-confirmation": logged, and used in tests */
    type: string;
    /** Sends this logical email at most once (also used as Resend's idempotency key) */
    dedupeKey?: string;
    from?: string;
    replyTo?: string;
    /** Builds the content. Non-essential email gets the unsubscribe page URL and must show it. */
    content: (unsubscribeUrl: string | null) => Content;
};

export type SendResult = { sent: boolean; reason: string | null; providerId?: string | null };

export type Transport = (msg: {
    from: string;
    to: string;
    replyTo?: string;
    content: Content;
    headers: Record<string, string>;
    idempotencyKey?: string;
}) => Promise<{ id: string | null }>;

const FROM = "GhostSweep <support@ghostsweep.com>";

function mask(email: string): string {
    const at = email.lastIndexOf("@");
    return at <= 0 ? "***" : `${email[0]}***${email.slice(at)}`;
}

const resendTransport: Transport = async (msg) => {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const base = { from: msg.from, to: msg.to, headers: msg.headers, ...(msg.replyTo ? { replyTo: msg.replyTo } : {}) };
    const payload =
        "template" in msg.content
            ? { ...base, template: msg.content.template }
            : { ...base, subject: msg.content.subject, html: msg.content.html, text: msg.content.text };
    const { data, error } = await resend.emails.send(
        payload as Parameters<Resend["emails"]["send"]>[0],
        msg.idempotencyKey ? { idempotencyKey: msg.idempotencyKey } : undefined,
    );
    if (error) throw new Error(`Resend: ${error.name}: ${error.message}`);
    return { id: data?.id ?? null };
};

const logTransport: Transport = async (msg) => {
    const subject = "template" in msg.content ? `template ${msg.content.template.id}` : msg.content.subject;
    console.log(`[email:log] would send to ${mask(msg.to)}: ${subject}`);
    return { id: null };
};

function defaultTransport(): Transport {
    return process.env.EMAIL_TRANSPORT === "log" ? logTransport : resendTransport;
}

export async function sendEmail(
    email: GatedEmail,
    deps: { db?: SupabaseClient; transport?: Transport } = {},
): Promise<SendResult> {
    const db = deps.db ?? createAdminClient();
    const transport = deps.transport ?? defaultTransport();
    const essential = email.category === "essential";

    // Non-essential email needs a working one-click unsubscribe, or it doesn't go out
    const links = essential
        ? null
        : unsubscribeLinks(email.userId ? { userId: email.userId } : { email: email.to });
    if (!essential && !links) {
        console.error(`[email] ${email.type}: EMAIL_UNSUBSCRIBE_SECRET is not set; not sending non-essential email`);
        return { sent: false, reason: "no_unsubscribe_secret" };
    }

    const { data: gate, error } = await db.rpc("email_gate", {
        p_user_id: email.userId,
        p_email: email.to,
        p_category: email.category,
        p_email_type: email.type,
        p_dedupe_key: email.dedupeKey ?? null,
        p_claim: true,
    });
    if (error || !gate) {
        // Fail closed: if we can't tell whether we may send, we don't
        console.error(`[email] ${email.type}: gate failed, not sending:`, error?.message);
        return { sent: false, reason: "gate_error" };
    }
    if (!gate.allowed) return { sent: false, reason: gate.reason };

    try {
        const content = email.content(links?.pageUrl ?? null);
        if (links) assertHasUnsubscribe(content, links.pageUrl, email.type);
        const { id } = await transport({
            from: email.from ?? FROM,
            to: email.to,
            replyTo: email.replyTo,
            content,
            headers: { "X-Entity-Ref-ID": gate.log_id, ...(links?.headers ?? {}) },
            idempotencyKey: email.dedupeKey,
        });
        await db.rpc("email_gate_finish", { p_log_id: gate.log_id, p_sent: true, p_provider_id: id });
        return { sent: true, reason: null, providerId: id };
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await db.rpc("email_gate_finish", { p_log_id: gate.log_id, p_sent: false, p_error: message });
        console.error(`[email] ${email.type}: send to ${mask(email.to)} failed:`, message);
        return { sent: false, reason: "send_failed" };
    }
}

/** Non-essential email must show its unsubscribe link (hosted templates must take it as a variable). */
function assertHasUnsubscribe(content: Content, pageUrl: string, type: string) {
    const ok =
        "template" in content
            ? Object.values(content.template.variables ?? {}).includes(pageUrl)
            : [content.html, content.text].some((body) => body?.includes(pageUrl) || body?.includes(pageUrl.replace(/&/g, "&amp;")));
    if (!ok) throw new Error(`${type}: non-essential email without its unsubscribe link`);
}

// Server-only: send a deletion request's follow-up from the user's Outlook, in the request's conversation.
// Mirrors lib/gmail-sender.ts and lib/gmail-thread.ts, and ghostsweep-api src/utils/outlook.ts (which
// sends the first email). Sending needs Mail.Send, which users grant separately from the normal read-only
// connect (/api/microsoft/oauth?purpose=send); microsoft_accounts.send_scope_granted_at records it.
// In development and tests nothing is sent (GMAIL_TRANSPORT, see utils/send_email.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { decryptToken } from "@/utils/token_crypto";
import { gmailTransport } from "@/utils/send_email";
import type { ThreadMessage } from "@/lib/gmail-thread";

const GRAPH = "https://graph.microsoft.com/v1.0/me";
const TOKEN_URL = "https://login.microsoftonline.com/common/oauth2/v2.0/token";
const SEND_SCOPE = "https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/Mail.Read offline_access";

export type OutlookSenderErrorCode = "SENDER_NOT_CONNECTED" | "ALLOW_OUTLOOK_SEND";

export class OutlookSenderError extends Error {
    code: OutlookSenderErrorCode;
    constructor(code: OutlookSenderErrorCode, message: string) {
        super(message);
        this.code = code;
        this.name = "OutlookSenderError";
    }
}

/** Microsoft Graph rejected a call. 401/403 mean the token was revoked or lacks Mail.Send. */
export class GraphSendError extends Error {
    status: number;
    constructor(status: number, message: string) {
        super(message);
        this.status = status;
        this.name = "GraphSendError";
    }
}

/** An access token that can send from this Outlook address. Refreshed with the send scope every time. */
export async function getOutlookSender(supabase: SupabaseClient, userId: string, address: string) {
    const { data: accounts, error } = await supabase
        .from("microsoft_accounts")
        .select("outlook_address, refresh_token_encrypted, send_scope_granted_at")
        .eq("user_id", userId);
    if (error) throw error;

    const account = (accounts ?? []).find((a) => a.outlook_address?.toLowerCase() === address.trim().toLowerCase());
    if (!account) throw new OutlookSenderError("SENDER_NOT_CONNECTED", `${address} isn't connected to GhostSweep.`);
    const notAllowed = new OutlookSenderError("ALLOW_OUTLOOK_SEND", `Allow GhostSweep to send from ${account.outlook_address} first.`);
    if (!account.send_scope_granted_at || !account.refresh_token_encrypted) throw notAllowed;

    let refreshToken: string;
    try {
        refreshToken = decryptToken(account.refresh_token_encrypted);
    } catch (e) {
        console.error("Outlook refresh token decrypt failed:", e);
        throw notAllowed;
    }
    const res = await fetch(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            client_id: process.env.MICROSOFT_CLIENT_ID!,
            client_secret: process.env.MICROSOFT_CLIENT_SECRET!,
            refresh_token: refreshToken,
            grant_type: "refresh_token",
            scope: SEND_SCOPE,
        }),
    });
    if (!res.ok) {
        console.error("Outlook token refresh failed:", res.status, await res.text());
        throw notAllowed;
    }
    const data = (await res.json()) as { access_token: string };
    return { outlookAddress: account.outlook_address as string, accessToken: data.access_token };
}

async function graph<T>(token: string, path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${GRAPH}${path}`, {
        ...init,
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            // Ids that survive the message moving between folders
            Prefer: 'IdType="ImmutableId"',
            ...(init?.headers || {}),
        },
    });
    if (!res.ok) throw new GraphSendError(res.status, `Graph ${path.split("?")[0]} failed: ${res.status}`);
    if (res.status === 202 || res.status === 204) return undefined as T;
    return res.json() as Promise<T>;
}

type GraphMessage = {
    id: string;
    subject?: string;
    from?: { emailAddress?: { address?: string } };
    sentDateTime?: string;
    receivedDateTime?: string;
    isDraft?: boolean;
};

/** Messages in one Outlook conversation (no bodies), oldest first. */
export async function getConversation(accessToken: string, conversationId: string): Promise<ThreadMessage[]> {
    if (conversationId.startsWith("fake-")) return [];
    const params = new URLSearchParams({
        $filter: `conversationId eq '${conversationId.replace(/'/g, "''")}'`,
        $select: "id,subject,from,sentDateTime,receivedDateTime,isDraft",
        $top: "50",
    });
    const data = await graph<{ value?: GraphMessage[] }>(accessToken, `/messages?${params}`);
    return (data.value ?? [])
        .map((m) => ({
            id: m.id,
            internalDate: Date.parse(m.receivedDateTime || m.sentDateTime || "") || 0,
            labelIds: m.isDraft ? ["DRAFT"] : [],
            from: (m.from?.emailAddress?.address ?? "").trim().toLowerCase(),
            subject: m.subject ?? "",
            messageId: "",
        }))
        .sort((a, b) => a.internalDate - b.internalDate);
}

/**
 * Sends a follow-up. With the original message's id it's a reply to that message, so it stays in the
 * conversation (to the company, not back to the user: the original is in the user's Sent Items).
 * Without one it's a new email with a "Re:" subject.
 */
export async function sendOutlookFollowUp(
    accessToken: string,
    msg: { to: string; subject: string; body: string; replyToMessageId?: string | null },
): Promise<{ id: string | null }> {
    if (gmailTransport() === "log") {
        console.log(`[outlook:log] Not sent (GMAIL_TRANSPORT=log). To ${msg.to}: "${msg.subject}" (${msg.body.length} chars)`);
        return { id: `fake-${randomUUID()}` };
    }
    const toRecipients = [{ emailAddress: { address: msg.to } }];
    if (msg.replyToMessageId && !msg.replyToMessageId.startsWith("fake-")) {
        await graph(accessToken, `/messages/${encodeURIComponent(msg.replyToMessageId)}/reply`, {
            method: "POST",
            body: JSON.stringify({ message: { toRecipients }, comment: msg.body }),
        });
    } else {
        await graph(accessToken, "/sendMail", {
            method: "POST",
            body: JSON.stringify({
                message: { subject: msg.subject, body: { contentType: "Text", content: msg.body }, toRecipients },
                saveToSentItems: true,
            }),
        });
    }
    // Graph returns no id for either
    return { id: null };
}

// Server-only: read a Gmail thread's headers so a follow-up is a proper in-thread reply, and so we can
// tell whether the service has answered. Mirrors ghostsweep-api src/utils/gmail.ts.

export type ThreadMessage = {
    id: string;
    internalDate: number;
    labelIds: string[];
    from: string;
    subject: string;
    messageId: string;
};

type Header = { name: string; value: string };

function header(headers: Header[] | undefined, name: string) {
    return headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function addressOf(from: string) {
    const m = from.match(/<([^>]+)>/);
    return (m ? m[1] : from).trim().toLowerCase();
}

/** Messages in a thread (headers only), oldest first. */
export async function getThread(accessToken: string, threadId: string): Promise<ThreadMessage[]> {
    // Sent by the fake sender (development): there's no such thread in Gmail
    if (threadId.startsWith("fake-")) return [];
    const params = new URLSearchParams({ format: "metadata" });
    for (const h of ["From", "Subject", "Message-ID"]) params.append("metadataHeaders", h);
    const res = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?${params}`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) throw new Error(`Gmail thread fetch failed: ${res.status}`);
    const data = (await res.json()) as {
        messages?: { id: string; internalDate: string; labelIds?: string[]; payload?: { headers?: Header[] } }[];
    };
    return (data.messages ?? [])
        .map((m) => ({
            id: m.id,
            internalDate: Number(m.internalDate),
            labelIds: m.labelIds ?? [],
            from: addressOf(header(m.payload?.headers, "From")),
            subject: header(m.payload?.headers, "Subject"),
            messageId: header(m.payload?.headers, "Message-ID"),
        }))
        .sort((a, b) => a.internalDate - b.internalDate);
}

/** Messages someone other than the sender wrote, after `sinceMs`. */
export function inboundSince(thread: ThreadMessage[], senderEmail: string, sinceMs: number) {
    const me = senderEmail.toLowerCase();
    return thread.filter(
        (m) => m.from !== me && !m.labelIds.includes("SENT") && !m.labelIds.includes("DRAFT") && m.internalDate > sinceMs,
    );
}

/** Subject and RFC headers that keep a new message in this thread (Gmail requires a matching subject). */
export function replyHeaders(thread: ThreadMessage[]) {
    const base = thread[0]?.subject?.trim() || "Data deletion request";
    const ids = thread.map((m) => m.messageId).filter(Boolean).slice(-20);
    return {
        subject: /^re:/i.test(base) ? base : `Re: ${base}`,
        inReplyTo: thread[thread.length - 1]?.messageId || undefined,
        references: ids.length ? ids.join(" ") : undefined,
    };
}

// How a deletion request reads to the user: status labels, the next step, and what needs them.
// Shared by the Deletions tab, the account page and its timeline. Safe for client components.

/** "12 Dec" (or "12 Dec 2027" outside this year). formatDate is relative and can't show future dates. */
export function formatDay(iso: string | null): string {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}),
    });
}

export type ReplyCategory =
    | "acknowledged"
    | "processing"
    | "needs_verification"
    | "completed"
    | "refused"
    | "unmonitored"
    | "bounced"
    | "auto_reply";

/** The fields these helpers read; API rows carry more. */
export type DeletionRequestState = {
    status: string;
    deletion_method: string | null;
    sent_at: string | null;
    follow_up_count: number | null;
    next_follow_up_at: string | null;
    last_reply_category: ReplyCategory | string | null;
    // Deletion requests v2 (flow_version 2): queued sends, user-set outcomes, one previewed follow-up
    flow_version?: number | null;
    scheduled_send_at?: string | null;
    send_error?: string | null;
    legal_due_at?: string | null;
    follow_up_due_at?: string | null;
    no_reply_at?: string | null;
    previous_status?: string | null;
    last_reply_snippet?: string | null;
    /** v2: the mailbox it's sent from (null/undefined: Gmail, as every v1 request was). */
    sender_provider?: "gmail" | "outlook" | null;
    /** v2, Pro: GhostSweep sends the follow-up itself when it's due (false once the user isn't on Pro). */
    auto_follow_up?: boolean | null;
};

/** "Gmail" or "Outlook": the mailbox a request goes out from, for copy like "from your Gmail". */
export function mailboxName(r: { sender_provider?: string | null }): "Gmail" | "Outlook" {
    return r.sender_provider === "outlook" ? "Outlook" : "Gmail";
}

export const MAX_FOLLOW_UPS = 3; // matches send-deletion-follow.ts

export const STATUS_META: Record<string, { label: string; className: string }> = {
    drafted: { label: "Drafted", className: "bg-foreground/10 text-foreground/75 border-foreground/20" },
    queued: { label: "Sending soon", className: "bg-foreground/10 text-foreground/75 border-foreground/20" },
    sent: { label: "Waiting for reply", className: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20" },
    received: { label: "Acknowledged", className: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20" },
    needs_verification: { label: "Needs you", className: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25" },
    in_progress: { label: "In progress", className: "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20" },
    completed: { label: "Deleted", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20" },
    failed: { label: "Didn't go through", className: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20" },
    expired: { label: "Expired", className: "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/20" },
    refused: { label: "Refused", className: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20" },
    no_reply: { label: "No reply", className: "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/20" },
};

/** v2 labels where they differ: "sent" waits, "received" is a reply the user still has to read. */
const STATUS_META_V2: Record<string, { label: string; className: string }> = {
    sent: { label: "Waiting", className: STATUS_META.sent.className },
    received: { label: "Reply received", className: STATUS_META.received.className },
};

export function isV2(r: Pick<DeletionRequestState, "flow_version"> | null | undefined) {
    return r?.flow_version === 2;
}

export function statusMeta(r: Pick<DeletionRequestState, "status" | "flow_version">) {
    return (isV2(r) ? STATUS_META_V2[r.status] : undefined) ?? STATUS_META[r.status] ?? STATUS_META.drafted;
}

/** Whole days since the request went out (null until it has). */
export function daysWaiting(r: Pick<DeletionRequestState, "sent_at">, now = new Date()): number | null {
    if (!r.sent_at) return null;
    return Math.max(0, Math.floor((now.getTime() - new Date(r.sent_at).getTime()) / (24 * 60 * 60 * 1000)));
}

/** v2: no reply yet and the follow-up date has come, so we offer the one-click follow-up. */
export function followUpDue(r: DeletionRequestState, now = new Date()) {
    return (
        isV2(r) &&
        !r.auto_follow_up &&
        r.status === "sent" &&
        (r.follow_up_count ?? 0) === 0 &&
        !!r.follow_up_due_at &&
        new Date(r.follow_up_due_at).getTime() <= now.getTime()
    );
}

export const REPLY_LABEL: Record<string, string> = {
    acknowledged: "Confirmed they received it",
    processing: "Said the deletion is under way",
    needs_verification: "Asked you to verify or take a step",
    completed: "Confirmed your account is deleted",
    refused: "Declined the request",
    unmonitored: "Said this address doesn't take requests",
    bounced: "The email bounced",
    auto_reply: "Sent an automatic reply",
};

/** True when the request went out by email from GhostSweep (not a self-marked deletion). */
export function wasSent(r: DeletionRequestState) {
    return r.deletion_method === "email" && !!r.sent_at;
}

/** Things only the user can move forward. */
export function needsAttention(r: DeletionRequestState) {
    if (r.status === "needs_verification") return true;
    if (isV2(r)) return r.status === "received" || r.status === "no_reply" || r.status === "failed" || followUpDue(r);
    if (r.status === "failed") return ["bounced", "unmonitored", "refused"].includes(r.last_reply_category ?? "");
    return r.status === "sent" && (r.follow_up_count ?? 0) >= MAX_FOLLOW_UPS && !r.next_follow_up_at;
}

/** Sending to the same address again would fail the same way. */
export function emailDeadEnd(r: DeletionRequestState | null | undefined) {
    return !!r && r.status === "failed" && ["bounced", "unmonitored"].includes(r.last_reply_category ?? "");
}

/** One plain sentence: where the request stands and what happens next. */
export function nextStep(r: DeletionRequestState, serviceName = "The service"): string {
    if (isV2(r)) return nextStepV2(r, serviceName);
    const followUps = r.follow_up_count ?? 0;
    switch (r.status) {
        case "sent":
            if (r.next_follow_up_at) {
                return followUps > 0
                    ? `Followed up ${followUps}×. Next follow-up ${formatDay(r.next_follow_up_at)}.`
                    : `Waiting for a reply. We'll follow up on ${formatDay(r.next_follow_up_at)} if they don't answer.`;
            }
            return followUps >= MAX_FOLLOW_UPS
                ? `No reply after ${MAX_FOLLOW_UPS} follow-ups. Try their deletion page or contact them another way.`
                : "Waiting for a reply.";
        case "received":
            return `${serviceName} confirmed they got your request. We'll tell you when they reply again.`;
        case "in_progress":
            return wasSent(r) ? `${serviceName} says the deletion is under way.` : "You started this on their site.";
        case "needs_verification":
            return `${serviceName} needs something from you first. Open their reply to see what, and answer them directly.`;
        case "completed":
            return wasSent(r) ? `${serviceName} confirmed your account is deleted.` : "You marked this account as deleted.";
        case "failed":
            if (r.last_reply_category === "bounced") return "The address bounced. Use their deletion page or account settings instead.";
            if (r.last_reply_category === "unmonitored") return "That address doesn't take deletion requests. Use their deletion page or account settings instead.";
            if (r.last_reply_category === "refused") return `${serviceName} declined. Open their reply to see why.`;
            return "This request didn't go through.";
        case "expired":
            return "This request expired.";
        default:
            return "Not sent yet.";
    }
}

/** v2: GhostSweep sends and tracks; the user decides how it ended. */
function nextStepV2(r: DeletionRequestState, serviceName: string): string {
    switch (r.status) {
        case "queued":
            return r.scheduled_send_at
                ? `We'll send it from your ${mailboxName(r)} on ${formatDay(r.scheduled_send_at)}. ${serviceName} does the deletion.`
                : `We'll send it from your ${mailboxName(r)} shortly. ${serviceName} does the deletion.`;
        case "sent":
            if ((r.follow_up_count ?? 0) > 0) return "You followed up. If they still don't reply, we'll point you to other ways to delete it.";
            if (followUpDue(r)) return `${serviceName} hasn't confirmed your request. You can send a follow-up.`;
            return r.follow_up_due_at
                ? `Waiting for ${serviceName} to reply. If they haven't by ${formatDay(r.follow_up_due_at)}, we'll help you follow up.`
                : `Waiting for ${serviceName} to reply.`;
        case "received":
            return `${serviceName} replied. Read it in ${mailboxName(r)}, then tell us what happened.`;
        case "needs_verification":
            return `${serviceName} needs something from you first. Reply to them from your ${mailboxName(r)}.`;
        case "in_progress":
            return `${serviceName} says the deletion is under way.`;
        case "completed":
            return "You confirmed this account is deleted.";
        case "refused":
            return `${serviceName} declined. Their deletion page or account settings may still work.`;
        case "no_reply":
            return `${serviceName} didn't reply, even after a follow-up. Try their deletion page or the steps for this account.`;
        case "failed":
            if (r.last_reply_category === "bounced") return "The address bounced. Use their deletion page or account settings instead.";
            return r.send_error || "This request didn't go through.";
        default:
            return "Not sent yet.";
    }
}

/** A message in the user's own Gmail (the sender mailbox), opened in the right account. */
export function gmailMessageUrl(senderEmail: string | null, messageOrThreadId: string | null) {
    if (!senderEmail || !messageOrThreadId) return null;
    return `https://mail.google.com/mail/?authuser=${encodeURIComponent(senderEmail)}#all/${messageOrThreadId}`;
}

const OUTLOOK_CONSUMER = /@(outlook|hotmail|live|msn)\.[a-z.]+$/i;

/** A message in the user's Outlook on the web (personal or Microsoft 365). Mirrors ghostsweep-api's outlookMessageUrl. */
export function outlookMessageUrl(senderEmail: string | null, messageId: string | null) {
    if (!senderEmail || !messageId) return null;
    const host = OUTLOOK_CONSUMER.test(senderEmail) ? "https://outlook.live.com/mail/0" : "https://outlook.office.com/mail";
    return `${host}/deeplink/read/${encodeURIComponent(messageId)}`;
}

/**
 * Links for a request's emails, in whichever mailbox sent it. Gmail opens a thread by its id; Outlook needs a
 * message id (thread_id holds Outlook's conversation id, which can't be opened directly).
 */
export function requestLinks(r: {
    sender_email: string | null;
    sender_provider?: string | null;
    thread_id?: string | null;
    gmail_message_id?: string | null;
    last_reply_message_id?: string | null;
}) {
    const outlook = r.sender_provider === "outlook";
    const open = (id: string | null | undefined) => (outlook ? outlookMessageUrl(r.sender_email, id ?? null) : gmailMessageUrl(r.sender_email, id ?? null));
    return {
        mailbox: outlook ? ("Outlook" as const) : ("Gmail" as const),
        sent: open(outlook ? r.gmail_message_id : r.thread_id),
        reply: open(r.last_reply_message_id),
    };
}

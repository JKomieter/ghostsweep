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
};

export const MAX_FOLLOW_UPS = 3; // matches send-deletion-follow.ts

export const STATUS_META: Record<string, { label: string; className: string }> = {
    drafted: { label: "Drafted", className: "bg-foreground/10 text-foreground/75 border-foreground/20" },
    sent: { label: "Waiting for reply", className: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20" },
    received: { label: "Acknowledged", className: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20" },
    needs_verification: { label: "Needs you", className: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25" },
    in_progress: { label: "In progress", className: "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20" },
    completed: { label: "Deleted", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20" },
    failed: { label: "Didn't go through", className: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20" },
    expired: { label: "Expired", className: "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/20" },
};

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
    if (r.status === "failed") return ["bounced", "unmonitored", "refused"].includes(r.last_reply_category ?? "");
    return r.status === "sent" && (r.follow_up_count ?? 0) >= MAX_FOLLOW_UPS && !r.next_follow_up_at;
}

/** Sending to the same address again would fail the same way. */
export function emailDeadEnd(r: DeletionRequestState | null | undefined) {
    return !!r && r.status === "failed" && ["bounced", "unmonitored"].includes(r.last_reply_category ?? "");
}

/** One plain sentence: where the request stands and what happens next. */
export function nextStep(r: DeletionRequestState, serviceName = "The service"): string {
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

/** A message in the user's own Gmail (the sender mailbox), opened in the right account. */
export function gmailMessageUrl(senderEmail: string | null, messageOrThreadId: string | null) {
    if (!senderEmail || !messageOrThreadId) return null;
    return `https://mail.google.com/mail/?authuser=${encodeURIComponent(senderEmail)}#all/${messageOrThreadId}`;
}

// Reasons offered when a user deletes their GhostSweep account. Shared by the delete dialog
// and /api/account/delete, which stores the chosen label (or the user's own words) in deleted_users.

export const DELETE_REASONS = [
    { id: "not_useful", label: "GhostSweep didn't find anything useful", ask: "What were you hoping to find? (optional)" },
    { id: "too_expensive", label: "It's too expensive" },
    { id: "privacy", label: "I'm worried about giving access to my inbox" },
    { id: "done", label: "I got what I needed" },
    { id: "too_many_emails", label: "Too many emails from GhostSweep" },
    { id: "other_tool", label: "I'm switching to another service", ask: "Which one? (optional)" },
    { id: "other", label: "Something else", ask: "Tell us what we could have done better" },
] as const satisfies readonly { id: string; label: string; ask?: string }[];

export type DeleteReasonId = (typeof DELETE_REASONS)[number]["id"];

export const DELETE_REASON_DETAILS_MAX = 500;

/** The follow-up question for a reason, or null when it needs none. */
export function deleteReasonQuestion(reason: DeleteReasonId | null): string | null {
    const match = DELETE_REASONS.find((r) => r.id === reason);
    return match && "ask" in match ? match.ask : null;
}

// Turns the dialog's answer into the text stored in deleted_users.reason.
// Returns null when the answer is missing or invalid ("other" needs the user's own words; the rest are optional).
export function deleteReasonText(reason: unknown, details: unknown): string | null {
    const match = DELETE_REASONS.find((r) => r.id === reason);
    if (!match) return null;

    const extra = typeof details === "string" ? details.trim().slice(0, DELETE_REASON_DETAILS_MAX) : "";
    if (match.id === "other") return extra ? `Other: ${extra}` : null;
    return extra && "ask" in match ? `${match.label}: ${extra}` : match.label;
}

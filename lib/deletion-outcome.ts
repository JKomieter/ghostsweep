// The outcomes a user can set on a deletion request (v2), and Undo. GhostSweep never decides a
// request is done: a reply only moves it to "Reply received", and the user says what happened.
// Pure, shared by the outcome route, the UI (which buttons to show) and tests. Safe for client components.

export type Outcome = "deleted" | "needs_verification" | "refused";

export const OUTCOME_LABEL: Record<Outcome, string> = {
    deleted: "Deleted",
    needs_verification: "They need me to verify",
    refused: "Refused",
};

const STATUS_FOR: Record<Outcome, string> = {
    deleted: "completed",
    needs_verification: "needs_verification",
    refused: "refused",
};

// Only requests that went out can get an outcome; "queued" hasn't been sent yet
const SENT_STATES = ["sent", "received", "needs_verification", "in_progress", "no_reply", "refused", "failed"];

/** Outcomes offered for a request in this status (not the one it's already in). */
export function availableOutcomes(status: string): Outcome[] {
    if (!SENT_STATES.includes(status)) return [];
    return (Object.keys(STATUS_FOR) as Outcome[]).filter((o) => {
        if (STATUS_FOR[o] === status) return false;
        // A failed send never reached them: only "Deleted" (done another way) makes sense
        if (status === "failed") return o === "deleted";
        return true;
    });
}

export type OutcomeRow = { status: string; previous_status: string | null; completed_at: string | null };

export type OutcomeChange = {
    update: Record<string, string | null>;
    /** user_services.status to set alongside, if any */
    accountStatus: "deleted" | "active" | null;
};

/** The update for an outcome, or an error message when it isn't allowed from this status. */
export function applyOutcome(row: OutcomeRow, outcome: Outcome, now: Date): OutcomeChange | { error: string } {
    if (!availableOutcomes(row.status).includes(outcome)) {
        return { error: row.status === "queued" ? "This request hasn't been sent yet." : "That doesn't apply to this request." };
    }
    const iso = now.toISOString();
    const status = STATUS_FOR[outcome];
    return {
        update: {
            status,
            previous_status: row.status,
            completed_at: status === "completed" ? iso : null,
            // Once the user has decided, the reply snippet has done its job: don't keep it
            last_reply_snippet: null,
            next_follow_up_at: null,
            updated_at: iso,
        },
        accountStatus: status === "completed" ? "deleted" : null,
    };
}

/** Undo the last outcome: back to the status before it. */
export function undoOutcome(row: OutcomeRow, now: Date): OutcomeChange | { error: string } {
    if (!row.previous_status) return { error: "There's nothing to undo." };
    return {
        update: {
            status: row.previous_status,
            previous_status: null,
            completed_at: row.previous_status === "completed" ? row.completed_at : null,
            updated_at: now.toISOString(),
        },
        accountStatus: row.status === "completed" ? "active" : null,
    };
}

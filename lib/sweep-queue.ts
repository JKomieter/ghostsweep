// Scans wait their turn in a queue (sweep_events, worked by ghostsweep-api src/worker.ts): one inbox at
// a time per user, retried with backoff when Gmail or Outlook is busy. This file says what each inbox's
// scan is doing, in words the app shows, and how many more scans the user's plan allows.

/** Statuses of a scan that hasn't finished: queued, or running one of its phases */
export const ACTIVE_SWEEP_STATUSES = [
    "pending",
    "processing",
    "account_discovery",
    "metadata_extraction",
    "service_normalisation",
    "account_classification",
    "data_ingestion",
    "newsletter_extraction",
    "value_extraction",
] as const;

export type SweepRow = {
    id: string;
    email: string | null;
    email_provider: string | null;
    status: string;
    progress: number | null;
    attempts?: number | null;
    next_attempt_at?: string | null;
    emails_scanned?: number | null;
    accounts_new?: number | null;
    accounts_total?: number | null;
    error_message?: string | null;
    created_at?: string | null;
    completed_at?: string | null;
    batch_id?: string | null;
};

/** Shown while a scan waits for its next try (ghostsweep-api src/utils/sweep-retry.ts RETRYING_MESSAGE) */
export const RETRY_NOTE = "Scan didn't finish, we'll retry automatically.";

export type InboxScanState = "queued" | "scanning" | "retrying" | "done" | "failed" | "cancelled";

export function isActiveSweep(status: string | null | undefined): boolean {
    return !!status && (ACTIVE_SWEEP_STATUSES as readonly string[]).includes(status);
}

/** "Queued", "Scanning 40%", "Done", "Failed, retrying" */
export function inboxScanState(row: SweepRow): { state: InboxScanState; label: string } {
    if (row.status === "pending") {
        if ((row.attempts ?? 0) > 0) return { state: "retrying", label: "Failed, retrying" };
        return { state: "queued", label: "Queued" };
    }
    if (isActiveSweep(row.status)) {
        const pct = Math.max(0, Math.min(99, Math.round(row.progress ?? 0)));
        return { state: "scanning", label: pct > 0 ? `Scanning ${pct}%` : "Scanning" };
    }
    if (row.status === "completed") {
        // A rescan soon after the last one only reads new mail; none is not a problem
        if (row.emails_scanned === 0) return { state: "done", label: "Done: no new emails" };
        return { state: "done", label: "Done" };
    }
    if (row.status === "cancelled") return { state: "cancelled", label: "Cancelled" };
    return { state: "failed", label: "Didn't finish" };
}

/** The newest scan of each inbox, newest inbox first */
export function latestPerInbox(rows: SweepRow[]): SweepRow[] {
    const seen = new Map<string, SweepRow>();
    const sorted = [...rows].sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
    for (const row of sorted) {
        const key = `${row.email_provider ?? ""}:${(row.email ?? "").toLowerCase()}`;
        if (!seen.has(key)) seen.set(key, row);
    }
    return [...seen.values()];
}

/**
 * How many more inbox scans the plan allows right now. Scans already queued or running count, so
 * queueing several inboxes can't go past the limit.
 * - Pro and Pro Annual: no limit
 * - Buster Pass: its remaining scan credits (each finished inbox scan uses one, as before)
 * - Free: one finished scan a month
 */
export function scanAllowance(o: {
    plan: "free" | "buster" | "pro" | "sentinel";
    scanCreditsRemaining: number | null | undefined;
    completedThisMonth: number;
    active: number;
}): number {
    if (o.plan === "pro" || o.plan === "sentinel") return Infinity;
    if (o.plan === "buster" && (o.scanCreditsRemaining ?? 0) > 0) return Math.max(0, (o.scanCreditsRemaining ?? 0) - o.active);
    return Math.max(0, 1 - o.completedThisMonth - o.active);
}

export type ConnectedInbox = { email: string; provider: "gmail" | "outlook" };

/** "Scan all": every connected inbox that isn't already queued or scanning */
export function inboxesToQueue(connected: ConnectedInbox[], activeRows: Pick<SweepRow, "email" | "email_provider">[]): ConnectedInbox[] {
    const busy = new Set(activeRows.map((r) => `${r.email_provider}:${(r.email ?? "").toLowerCase()}`));
    return connected.filter((i) => !busy.has(`${i.provider}:${i.email.toLowerCase()}`));
}

/**
 * The "scan complete" line in the app, from the dashboard's own counts (never the number of sender
 * domains one scan saw): "23 new accounts, 512 total".
 */
export function scanResultSummary(o: { accountsTotal?: number | null; accountsNew?: number | null; emailsScanned?: number | null; breachesFound?: number | null }): string {
    if (o.emailsScanned === 0) return "No new emails since your last scan, so nothing changed.";
    if (o.accountsTotal === null || o.accountsTotal === undefined) return "Your dashboard is up to date.";
    const total = o.accountsTotal;
    const n = (x: number) => x.toLocaleString("en-US");
    const accounts = o.accountsNew !== null && o.accountsNew !== undefined && o.accountsNew < total
        ? `${n(o.accountsNew)} new account${o.accountsNew === 1 ? "" : "s"}, ${n(total)} total`
        : `${n(total)} account${total === 1 ? "" : "s"}`;
    const breaches = o.breachesFound ? `, ${n(o.breachesFound)} with a breach` : "";
    return `${accounts}${breaches}.`;
}

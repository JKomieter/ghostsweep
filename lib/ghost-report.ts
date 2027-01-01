// The monthly ghost report (Pro): what changed in the user's footprint over one calendar month. Written by
// ghostsweep-api (src/digest/ghost-report.ts, run by scripts/monthly-ghost-report.ts) into ghost_reports.data, and
// shown at /dashboard/ghost-report. Keep this type in step with GhostReportData there. Safe for client components.

export type GhostReportData = {
    /** Accounts that first emailed the user during the month */
    newAccounts: { count: number; names: string[] };
    /** Breaches that happened or became public during the month */
    newBreaches: { service: string; breach: string; passwords: boolean }[];
    /** Found during the month but not new then, or (imported accounts) with no known start */
    olderFound: { accounts: number; breaches: number };
    /** Subscriptions whose price went up during the month (cents) */
    priceIncreases: { service: string; oldCents: number; newCents: number; frequency: string | null }[];
    /** Gift cards and credits expiring in the 30 days after the month ends */
    expiringSoon: { service: string; cents: number | null; date: string }[];
    /** Deletion requests sent during the month */
    deletionsSent: number;
    /** Companies that confirmed a deletion during the month */
    deletionsConfirmed: { service: string; date: string }[];
    /** Gift cards, credits and refunds found during the month (cents). Not shown: it has no currency. */
    foundCents: number;
};

export type GhostReport = {
    id: string;
    period_start: string;
    period_end: string;
    data: GhostReportData;
};

/** "December 2026" for a report's month. */
export function reportMonth(periodStart: string): string {
    const d = new Date(`${periodStart}T00:00:00Z`);
    return d.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** True when nothing changed in the month: the page says so instead of showing empty sections. */
export function isQuietMonth(d: GhostReportData): boolean {
    return (
        d.newAccounts.count === 0 &&
        d.newBreaches.length === 0 &&
        d.priceIncreases.length === 0 &&
        d.expiringSoon.length === 0 &&
        d.deletionsSent === 0 &&
        d.deletionsConfirmed.length === 0 &&
        d.olderFound.accounts === 0 &&
        d.olderFound.breaches === 0
    );
}

/** "5%": amounts are stored without a currency, and a percentage is right in all of them. */
export function priceRise(p: { oldCents: number; newCents: number }): string {
    return `${Math.max(1, Math.round(((p.newCents - p.oldCents) / p.oldCents) * 100))}%`;
}

/** The first day of the month after `now` (UTC), when the next report is written. */
export function nextReportDate(now = new Date()): Date {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

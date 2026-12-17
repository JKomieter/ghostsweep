// How deletion requests (v2) are paced and limited: the free plan's monthly allowance, spacing between
// sends, and a daily cap per user, so a mailbox never fires off a burst of legal emails at once.
// Pure functions, shared by the queue route and its tests. Safe for client components.
import { FREE_DELETION_REQUESTS_PER_MONTH } from "@/lib/plans";

/** Seconds between two sends from one user: 3 a minute. */
export const SEND_SPACING_SECONDS = 20;
/** Most requests sent for one user in a UTC day; the rest wait for the next day. */
export const DAILY_SEND_CAP = 20;
/** Most accounts in one "Send deletion requests" batch. */
export const MAX_REQUESTS_PER_BATCH = 25;
/** After the follow-up, days without a reply before a request becomes "No reply". */
export const NO_REPLY_AFTER_FOLLOW_UP_DAYS = 15;

const DAY_MS = 24 * 60 * 60 * 1000;

/** First instant of the UTC month: free allowances reset then. */
export function monthStartUtc(now: Date): Date {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export function nextMonthStartUtc(now: Date): Date {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

function utcDayStart(d: Date): number {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** Free requests left this month; null means unlimited (paid plans). */
export function freeRequestsLeft(hasPaidAccess: boolean, usedThisMonth: number): number | null {
    if (hasPaidAccess) return null;
    return Math.max(0, FREE_DELETION_REQUESTS_PER_MONTH - usedThisMonth);
}

/** The monthly limit to claim against: null (unlimited) for paid plans. */
export function monthlyLimit(hasPaidAccess: boolean): number | null {
    return hasPaidAccess ? null : FREE_DELETION_REQUESTS_PER_MONTH;
}

/**
 * Send times for `count` new requests. `taken` are this user's send times already booked from today on
 * (queued or sent), so a second batch lines up behind the first. Times are SEND_SPACING_SECONDS apart,
 * never before `now`, and no UTC day gets more than DAILY_SEND_CAP: the rest move to the next day.
 */
export function scheduleSends(count: number, now: Date, taken: Date[] = []): Date[] {
    const spacing = SEND_SPACING_SECONDS * 1000;
    const perDay = new Map<number, number>();
    let last = -Infinity;
    for (const t of taken) {
        const day = utcDayStart(t);
        perDay.set(day, (perDay.get(day) ?? 0) + 1);
        last = Math.max(last, t.getTime());
    }

    const out: Date[] = [];
    let cursor = Math.max(now.getTime(), last + spacing);
    for (let i = 0; i < count; i++) {
        while ((perDay.get(utcDayStart(new Date(cursor))) ?? 0) >= DAILY_SEND_CAP) {
            cursor = utcDayStart(new Date(cursor)) + DAY_MS;
        }
        const day = utcDayStart(new Date(cursor));
        perDay.set(day, (perDay.get(day) ?? 0) + 1);
        out.push(new Date(cursor));
        cursor += spacing;
    }
    return out;
}

/** A request that's queued, out, or done: sending another would duplicate it. */
export function blocksNewRequest(row: { status: string | null; deletion_method: string | null } | null | undefined): boolean {
    if (!row) return false;
    if (["queued", "sent", "received", "needs_verification", "completed"].includes(row.status ?? "")) return true;
    return row.status === "in_progress" && row.deletion_method === "email";
}

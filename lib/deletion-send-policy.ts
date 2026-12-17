// How deletion requests (v2) are paced and limited: each plan's allowance, spacing between
// sends, and a daily cap per user, so a mailbox never fires off a burst of legal emails at once.
// Pure functions, shared by the queue route and its tests. Safe for client components.
import { BUSTER_DELETION_REQUESTS, FREE_DELETION_REQUESTS_PER_MONTH, type PlanId } from "@/lib/plans";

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

/**
 * How many deletion requests a user may send, and from when they're counted:
 * - Free: FREE_DELETION_REQUESTS_PER_MONTH each UTC month
 * - Buster Pass: BUSTER_DELETION_REQUESTS from the purchase (buying another pass starts a new 10).
 *   Passes bought before the limit existed are unlimited.
 * - Pro and Annual: unlimited
 */
export type DeletionAllowance =
    | { kind: "unlimited" }
    | { kind: "monthly"; limit: number; since: Date; resetsAt: Date }
    | { kind: "pass"; limit: number; since: Date };

export type AllowanceSubscription = {
    last_payment_at?: string | null;
    unlimited_deletion_requests?: boolean | null;
} | null | undefined;

export function deletionAllowance(plan: PlanId, row: AllowanceSubscription, now: Date): DeletionAllowance {
    if (plan === "pro" || plan === "sentinel") return { kind: "unlimited" };
    if (plan === "buster") {
        if (row?.unlimited_deletion_requests) return { kind: "unlimited" };
        const paid = row?.last_payment_at ? new Date(row.last_payment_at) : null;
        return { kind: "pass", limit: BUSTER_DELETION_REQUESTS, since: paid && !isNaN(paid.getTime()) ? paid : new Date(0) };
    }
    return { kind: "monthly", limit: FREE_DELETION_REQUESTS_PER_MONTH, since: monthStartUtc(now), resetsAt: nextMonthStartUtc(now) };
}

/** Requests left under an allowance, given how many were sent since it started; null means unlimited. */
export function requestsLeft(allowance: DeletionAllowance, used: number): number | null {
    if (allowance.kind === "unlimited") return null;
    return Math.max(0, allowance.limit - used);
}

/** The limit to claim against (claim_deletion_sends): null when unlimited. */
export function allowanceLimit(allowance: DeletionAllowance): number | null {
    return allowance.kind === "unlimited" ? null : allowance.limit;
}

/** When the count starts: the claim function counts initial sends from here. */
export function allowanceSince(allowance: DeletionAllowance): Date {
    return allowance.kind === "unlimited" ? new Date(0) : allowance.since;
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

/**
 * Why a batch can't be queued on a limited plan, and what upgrading gets. `left` is what the allowance has
 * left (0 when it's used up).
 */
export function allowanceExceededMessage(allowance: DeletionAllowance, left: number): string {
    if (allowance.kind === "unlimited") return "";
    const pro = "Pro sends as many as you need, with automatic follow-ups.";
    if (allowance.kind === "pass") {
        return left === 0
            ? `You've used the ${allowance.limit} deletion requests in your Buster Pass. ${pro}`
            : `Your Buster Pass has ${left} deletion request${left === 1 ? "" : "s"} left. Untick some accounts, or upgrade to Pro for unlimited requests.`;
    }
    return left === 0
        ? `You've used this month's ${allowance.limit} free deletion requests. ${pro}`
        : `Free accounts get ${allowance.limit} deletion requests a month and you have ${left} left. Untick some accounts, or upgrade to Pro for unlimited requests.`;
}

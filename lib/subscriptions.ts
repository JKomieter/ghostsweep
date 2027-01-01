// Subscriptions, the same way everywhere (subscriptions page, dashboard, Settings): one pass over the
// user's found_values subscription rows that produces both the list and the totals, so a total can
// never include something the list doesn't show.
//
// Money stays in integer cents. Monthly equivalents are rounded per subscription.

import { sumMoney, type MoneySum } from "@/lib/money";
import { isCountedSubscription, isPossibleSubscription, type ValueRow } from "@/lib/found-values";

export interface SubscriptionRow extends ValueRow {
    id: string;
    service_name?: string | null;
    service_id?: string | null;
    billing_frequency?: string | null;
    email_date?: string | null;
    email_from?: string | null;
    email_subject?: string | null;
    detected_at?: string | null;
    [key: string]: unknown;
}

export type Period = "daily" | "weekly" | "biweekly" | "monthly" | "quarterly" | "annual";

const PER_MONTH: Record<Period, number> = {
    daily: 365 / 12,
    weekly: 52 / 12,
    biweekly: 26 / 12,
    monthly: 1,
    quarterly: 1 / 3,
    annual: 1 / 12,
};

/** Monthly equivalent in whole cents. An unknown period counts as monthly (it's only ever "possible"). */
export function monthlyCents(amountCents: unknown, frequency: string | null | undefined): number {
    const cents = Number(amountCents) || 0;
    const factor = PER_MONTH[(frequency ?? "monthly") as Period] ?? 1;
    return Math.round(cents * factor);
}

/**
 * One subscription per service: "Google AI Pro (5 TB)", "Google AI Pro (5 TB) (" and
 * "Google AI Pro (5 TB) (Google One)" are the same. Bracketed details (plan size, the parent brand)
 * and a dangling "(" are ignored.
 */
export function subscriptionKey(row: { id: string; service_name?: string | null }): string {
    const base = (row.service_name ?? "").replace(/\([^)]*\)/g, " ").replace(/\(.*$/, " ");
    const compact = base.toLowerCase().replace(/[^a-z0-9]/g, "");
    return compact || (row.service_name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "") || row.id;
}

export type SubscriptionBucket = "counted" | "possible" | "canceled" | "kept" | "not_subscription" | "hidden";

/** Which list a row belongs to. "hidden": merged into another row, or expired (no longer billing). */
export function bucketOf(row: SubscriptionRow): SubscriptionBucket {
    if (row.merged_into) return "hidden";
    if (row.status === "canceled") return "canceled";
    if (row.status === "kept") return "kept";
    if (row.status !== "active") return "hidden";
    if (row.user_label === "not_recoverable" || row.confidence === "low") return "not_subscription";
    if (isCountedSubscription(row)) return "counted";
    if (isPossibleSubscription(row)) return "possible";
    return "not_subscription";
}

const time = (v: string | null | undefined) => (v ? new Date(v).getTime() : 0);

export interface SubscriptionGroup<T extends SubscriptionRow = SubscriptionRow> {
    key: string;
    bucket: SubscriptionBucket;
    /** The newest billing email for this service: what the list shows */
    row: T;
    /** Every row for the service in this bucket (older emails, duplicates) */
    rowIds: string[];
    monthlyCents: number;
}

export interface SubscriptionSummary<T extends SubscriptionRow = SubscriptionRow> {
    /** Active, confident: the monthly total */
    counted: SubscriptionGroup<T>[];
    /** Active, worth checking: the "possible" total */
    possible: SubscriptionGroup<T>[];
    canceled: SubscriptionGroup<T>[];
    kept: SubscriptionGroup<T>[];
    notSubscription: SubscriptionGroup<T>[];
    monthly: MoneySum;
    possibleMonthly: MoneySum;
    /** Number of counted subscriptions (what "N active subscriptions" means) */
    activeCount: number;
    possibleCount: number;
}

/** Monthly cost of some subscriptions, per currency (times `months` of each, for savings so far). */
export const sumGroups = (groups: SubscriptionGroup[], months: (g: SubscriptionGroup) => number = () => 1): MoneySum =>
    sumMoney(groups.map((g) => ({ amount: g.monthlyCents * months(g), currency: g.row.currency })));

/**
 * Group rows by service within each bucket, newest email first. A service counted once in "counted"
 * never also appears in "possible": the confident row wins.
 */
export function summarizeSubscriptions<T extends SubscriptionRow>(rows: T[]): SubscriptionSummary<T> {
    const groups = new Map<string, SubscriptionGroup<T>>();
    const sorted = [...rows].sort((a, b) => time(b.email_date ?? b.detected_at) - time(a.email_date ?? a.detected_at));
    for (const row of sorted) {
        const bucket = bucketOf(row);
        if (bucket === "hidden") continue;
        const key = subscriptionKey(row);
        const id = `${bucket}:${key}`;
        const existing = groups.get(id);
        if (existing) {
            existing.rowIds.push(row.id);
            continue;
        }
        groups.set(id, { key, bucket, row, rowIds: [row.id], monthlyCents: monthlyCents(row.amount, row.billing_frequency) });
    }
    const all = [...groups.values()];
    const countedKeys = new Set(all.filter((g) => g.bucket === "counted").map((g) => g.key));
    const of = (b: SubscriptionBucket) => all.filter((g) => g.bucket === b);
    const counted = of("counted");
    const possible = of("possible").filter((g) => !countedKeys.has(g.key));
    return {
        counted,
        possible,
        canceled: of("canceled"),
        kept: of("kept"),
        notSubscription: of("not_subscription"),
        monthly: sumGroups(counted),
        possibleMonthly: sumGroups(possible),
        activeCount: counted.length,
        possibleCount: possible.length,
    };
}


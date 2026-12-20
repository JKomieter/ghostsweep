// Shared rules for "money found" so the dashboard, value page, paywall and emails all quote the same number.
// Mirrors isCounted / isPossible in ghostsweep-api/src/utils/value-rules.ts, which also decides
// each item's confidence and expiry_state. Keep the two in step.

/** found_values types that are money the user can get back (subscriptions are money going out). */
export const RECOVERABLE_VALUE_TYPES = ["gift_card", "coupon", "rewards", "refund"] as const;

/** Columns the totals need: select these wherever claimableCents / possibleCents are used. */
export const VALUE_TOTAL_COLUMNS = "type, amount, status, risk_level, confidence, expiry_state, merged_into, user_label, used_detected_at";

export type ValueRow = {
    type?: string | null;
    amount: unknown;
    status?: string | null;
    risk_level?: string | null;
    confidence?: string | null;
    expiry_state?: string | null;
    merged_into?: string | null;
    user_label?: string | null;
    /** A later email shows the code was redeemed (set by the scan; "correct" from the user overrides it) */
    used_detected_at?: string | null;
};

export type ValueConfidence = "high" | "medium" | "low";
export type ExpiryState = "active" | "expired" | "unknown" | "likely_expired";
export type ValueUserLabel = "not_recoverable" | "already_used" | "correct";

/** Still in play: active, not a likely scam, not a duplicate, not removed by the user. */
function inPlay(r: ValueRow): boolean {
    return (r.type == null || (RECOVERABLE_VALUE_TYPES as readonly string[]).includes(r.type))
        && r.status === "active"
        && r.risk_level !== "high_risk"
        && !r.merged_into
        && r.user_label !== "not_recoverable"
        && r.user_label !== "already_used"
        && !isDetectedUsed(r);
}

/** The scan found a later email showing this code was used, and the user hasn't said otherwise. */
export function isDetectedUsed(r: ValueRow): boolean {
    return Boolean(r.used_detected_at) && r.user_label !== "correct";
}

/** In the headline "recoverable" total: High confidence (or confirmed by the user) and not expired. */
export function isCounted(r: ValueRow): boolean {
    if (!inPlay(r)) return false;
    const state = r.expiry_state ?? "unknown";
    if (state !== "active" && state !== "unknown") return false;
    return r.confidence === "high" || r.user_label === "correct";
}

/** "Possible: $X to check": Medium items and likely-expired High items. Unassessed items count as Medium. */
export function isPossible(r: ValueRow): boolean {
    if (!inPlay(r) || isCounted(r)) return false;
    if (r.expiry_state === "expired") return false;
    // A refund over 90 days old has landed in the user's account long ago: nothing left to check
    if (r.type === "refund" && r.expiry_state === "likely_expired") return false;
    return (r.confidence ?? "medium") !== "low" || r.user_label === "correct";
}

const cents = (r: ValueRow) => Number(r.amount) || 0;

/** Cents in the headline total. */
export function claimableCents(rows: ValueRow[]): number {
    return rows.filter(isCounted).reduce((sum, r) => sum + cents(r), 0);
}

/** Cents worth checking, shown separately from the headline total. */
export function possibleCents(rows: ValueRow[]): number {
    return rows.filter(isPossible).reduce((sum, r) => sum + cents(r), 0);
}

/** In the monthly subscription total: High confidence (or confirmed), active, a real price. Mirrors the API. */
export function isCountedSubscription(r: ValueRow): boolean {
    return r.type === "subscription"
        && r.status === "active"
        && !r.merged_into
        && r.user_label !== "not_recoverable"
        && (Number(r.amount) || 0) > 0
        && (r.confidence === "high" || r.user_label === "correct" || r.confidence == null);
}

/** "Possible subscriptions to check": Medium ones, including free trials with no price yet. */
export function isPossibleSubscription(r: ValueRow): boolean {
    return r.type === "subscription"
        && r.status === "active"
        && !r.merged_into
        && r.user_label !== "not_recoverable"
        && r.confidence === "medium"
        && r.user_label !== "correct";
}

/** "•••• 4821": a gift card code or PIN shows its last 4 characters until the user taps Show. */
export function maskSecret(value: string): string {
    const v = value.trim();
    if (v.length <= 4) return "••••";
    return `•••• ${v.slice(-4)}`;
}

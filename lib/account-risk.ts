// Shared rules for what counts as an account and which accounts are risky, so the dashboard
// cards, the Risk Snapshot and the Accounts page all report the same numbers.

import { needsAccountEvidence, protectedReason } from "@/lib/protected-senders";

/** No email from a service for this long and we call the account unused. */
export const UNUSED_AFTER_DAYS = 365;

type ServiceFields = { category?: string | null; domain?: string | null };
type ServiceJoin = ServiceFields | ServiceFields[] | null | undefined;

export type AccountRow = {
    id: string;
    service_id: string | null;
    is_spam: boolean | null;
    last_seen_at: string | null;
};

function one(service: ServiceJoin): ServiceFields | null {
    return (Array.isArray(service) ? service[0] : service) ?? null;
}

/**
 * An account the user created, not a newsletter, spam sender or someone who just emailed them.
 * - Banks, government, schools, email providers, utilities and healthcare (lib/protected-senders) are
 *   always accounts, even when their marketing got them flagged as a newsletter.
 * - Otherwise the scan must have found account evidence (is_account): a one-off email, a parcel
 *   tracker or a review request isn't an account. Rows the user already acted on (status) or added
 *   from an import or a breach (source) count whatever the scan thought.
 * - Shipping carriers and invoice tools (Square, BILL, QuickBooks) are protected from Newsletters, but only
 *   count with that evidence.
 * Select is_account, status, source and services.domain for this check.
 */
export function isAccountRow(
    row: { is_spam: boolean | null; is_account: boolean | null; status?: string | null; source?: string | null },
    service: ServiceJoin,
): boolean {
    const s = one(service);
    const reason = protectedReason(s);
    const evidenceOnly = needsAccountEvidence(s);
    if (reason && !evidenceOnly) return true;
    const evidence =
        row.is_account !== false
        || (row.status != null && row.status !== "unsubscribed")
        || (row.source != null && row.source !== "gmail");
    if (!evidence) return false;
    if (reason && evidenceOnly) return true;
    return row.is_spam !== true && (s?.category ?? null) !== "Newsletter";
}

/** A newsletter or promo sender (the Newsletters page): flagged as spam or categorised Newsletter, and not an account */
export function isNewsletterRow(
    row: { is_spam: boolean | null; is_account: boolean | null; status?: string | null; source?: string | null },
    service: ServiceJoin,
): boolean {
    return !isAccountRow(row, service) && (row.is_spam === true || one(service)?.category === "Newsletter");
}

export function unusedCutoff(now = new Date()): string {
    return new Date(now.getTime() - UNUSED_AFTER_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function isUnused(row: { last_seen_at: string | null }, cutoffIso: string): boolean {
    return Boolean(row.last_seen_at && row.last_seen_at < cutoffIso);
}

export function isBreached(row: { service_id: string | null }, breachedServiceIds: Set<string>): boolean {
    return Boolean(row.service_id && breachedServiceIds.has(row.service_id));
}

// Risk order (which accounts are riskiest) is lib/risk-score accountRisk / compareAccountRisk.

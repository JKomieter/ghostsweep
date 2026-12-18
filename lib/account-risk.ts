// Shared rules for what counts as an account and which accounts are risky, so the dashboard
// cards, the Risk Snapshot and the Accounts page all report the same numbers.

import { protectedReason } from "@/lib/protected-senders";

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
 * A real account, not a newsletter or spam sender. Banks, government, schools, email providers,
 * utilities, healthcare and shipping (lib/protected-senders) are always accounts, even when their
 * marketing got them flagged as a newsletter: select services.domain for that check.
 */
export function isAccountRow(row: { is_spam: boolean | null }, service: ServiceJoin): boolean {
    const s = one(service);
    if (protectedReason(s)) return true;
    return row.is_spam !== true && (s?.category ?? null) !== "Newsletter";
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

// Marketing email is opt-in for accounts created on or after MARKETING_OPT_IN_FROM: GhostSweep is a privacy
// tool. Older accounts keep what they had (on unless they turned it off). The email gate applies the same rule
// in the database (supabase/migrations/20261224010000_minimal_email_cadence.sql); keep the two dates equal.

export const MARKETING_OPT_IN_FROM = new Date("2026-12-24T00:00:00Z");

export type MarketingPrefs = {
    marketing_opt_out_at?: string | null;
    marketing_opt_in_at?: string | null;
} | null | undefined;

/** Whether this user gets tips and offers: never after opting out, and only after opting in if they're new. */
export function marketingAllowed(prefs: MarketingPrefs, userCreatedAt: string | Date): boolean {
    if (prefs?.marketing_opt_out_at) return false;
    if (new Date(userCreatedAt) < MARKETING_OPT_IN_FROM) return true;
    return !!prefs?.marketing_opt_in_at;
}

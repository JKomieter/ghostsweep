// Domains a user said aren't theirs to delete: a family member's login from their password manager
// ("not_mine") or a website they run ("my_site"). Stored in user_excluded_domains; never listed as
// accounts, scored, matched to breaches or offered for deletion, by imports here or scans in
// ghostsweep-api (src/utils/excluded-domains.ts mirrors isExcluded).
import type { SupabaseClient } from "@supabase/supabase-js";

export type ExclusionReason = "not_mine" | "my_site";

export function normalizeDomain(domain: string | null | undefined): string {
    return (domain ?? "").trim().toLowerCase().replace(/^www\./, "").replace(/\.+$/, "");
}

/** The domain or any subdomain of it: excluding family.com covers mail.family.com too */
export function isExcluded(domain: string | null | undefined, excluded: ReadonlySet<string>): boolean {
    const d = normalizeDomain(domain);
    if (!d) return false;
    for (const x of excluded) if (d === x || d.endsWith(`.${x}`)) return true;
    return false;
}

/** Throws on database errors: an import or list must not quietly include what the user excluded */
export async function loadExcludedDomains(supabase: SupabaseClient, userId: string): Promise<Set<string>> {
    const { data, error } = await supabase.from("user_excluded_domains").select("domain").eq("user_id", userId).limit(5000);
    if (error) throw error;
    return new Set((data ?? []).map((r: { domain: string }) => normalizeDomain(r.domain)));
}

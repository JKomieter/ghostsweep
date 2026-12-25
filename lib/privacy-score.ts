// Load the user's live Privacy Score (lib/risk-score) for screens that don't already load their
// accounts. The Accounts page and Progress compute it from rows they've already read.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isAccountRow } from "@/lib/account-risk";
import { loadUserBreaches } from "@/lib/breaches";
import { breachesByService, privacyScore, riskInputOf, scoredAccount, type PrivacyScore } from "@/lib/risk-score";
import { fetchAllRows } from "@/lib/user-counts";

type Row = {
    id: string;
    service_id: string | null;
    is_spam: boolean | null;
    is_account: boolean | null;
    source?: string | null;
    first_seen_at: string | null;
    last_seen_at: string | null;
    services: { category: string | null; domain: string | null } | { category: string | null; domain: string | null }[] | null;
};

/**
 * Throws on database errors (a score without breaches would be wrong).
 * null when the user has no accounts to score: 100 would read as an all-clear.
 * Mirrored in ghostsweep-orchestration/src/privacy-score.ts (PDF report, scan email): keep the two in step.
 */
export async function loadPrivacyScore(supabase: SupabaseClient, userId: string, now = new Date()): Promise<PrivacyScore | null> {
    const [rows, deletions, breaches] = await Promise.all([
        fetchAllRows<Row>((from, to) =>
            supabase
                .from("user_services")
                .select("id, service_id, is_spam, is_account, status, source, first_seen_at, last_seen_at, services!inner ( category, domain )")
                .eq("user_id", userId)
                .order("id")
                .range(from, to) as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>,
        ),
        fetchAllRows<{ user_service_id: string }>((from, to) =>
            supabase.from("deletion_requests").select("user_service_id").eq("user_id", userId).order("id").range(from, to),
        ),
        loadUserBreaches(supabase, userId),
    ]);
    const closed = new Set(deletions.map((d) => d.user_service_id));
    const map = breachesByService(breaches.links);
    const accounts = rows.filter((r) => isAccountRow(r, r.services));
    if (accounts.length === 0) return null;
    return privacyScore(
        accounts.filter((r) => !closed.has(r.id)).map((r) => scoredAccount(riskInputOf(r, r.services, map), now)),
    );
}

// "How many accounts / newsletters does this user have": one definition for the dashboard, the Accounts
// page and Settings. Counts deduplicated user_services rows (one per service), never the raw number of
// sender domains a scan saw (sweep_events.services_found, which is per inbox and includes everything).
//
// - accounts: rows that are accounts (lib/account-risk isAccountRow), without a deletion request.
//   Includes ones you chose to keep; `kept` says how many of those there are.
// - newsletters: newsletter rows still active (not unsubscribed or deleted).

import type { SupabaseClient } from "@supabase/supabase-js";
import { isAccountRow, unusedCutoff } from "@/lib/account-risk";
import { countDeletionMix, type DeletionMix, type DeletionMixRow } from "@/lib/deletion-mix";

export interface ServiceCountRow {
    id: string;
    is_spam: boolean | null;
    is_account: boolean | null;
    source?: string | null;
    is_whitelisted?: boolean | null;
    status: string | null;
    last_seen_at?: string | null;
    services: { category: string | null; domain?: string | null } | { category: string | null; domain?: string | null }[] | null;
}

export interface UserServiceCounts {
    accounts: number;
    /** Accounts marked Keep (included in `accounts`) */
    kept: number;
    /** Accounts not seen in over a year (included in `accounts`) */
    unused: number;
    newsletters: number;
    /** Accounts with a deletion request (not in `accounts`) */
    withDeletionRequest: number;
}

export function countUserServices(rows: ServiceCountRow[], deletionRequestIds: Set<string>, now = new Date()): UserServiceCounts {
    const cutoff = unusedCutoff(now);
    let accounts = 0, kept = 0, unused = 0, newsletters = 0, withDeletionRequest = 0;
    for (const row of rows) {
        if (isAccountRow(row, row.services)) {
            if (deletionRequestIds.has(row.id)) {
                withDeletionRequest++;
                continue;
            }
            accounts++;
            if (row.is_whitelisted) kept++;
            if (row.last_seen_at && row.last_seen_at < cutoff) unused++;
        } else if (row.status === null || row.status === "active") {
            newsletters++;
        }
    }
    return { accounts, kept, unused, newsletters, withDeletionRequest };
}

const PAGE = 1000;

/** Every row of a query, 1000 at a time (PostgREST caps a response at 1000 rows). Throws on error. */
export async function fetchAllRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
        const { data, error } = await page(from, from + PAGE - 1);
        if (error) throw error;
        out.push(...(data ?? []));
        if (!data || data.length < PAGE) return out;
    }
}

/** Throws on database errors: show an error, never a 0. */
export async function loadUserServiceCounts(supabase: SupabaseClient, userId: string, now = new Date()): Promise<UserServiceCounts & { deletionMix: DeletionMix }> {
    const [rows, deletions] = await Promise.all([
        fetchAllRows<DeletionMixRow>((from, to) =>
            supabase
                .from("user_services")
                .select("id, is_spam, is_account, source, is_whitelisted, status, last_seen_at, email_provider, services!inner ( category, domain, service_deletion_playbooks ( deletion_url, deletion_email, verified_at, email_status ) )")
                .eq("user_id", userId)
                .order("id")
                .range(from, to) as unknown as PromiseLike<{ data: DeletionMixRow[] | null; error: unknown }>,
        ),
        fetchAllRows<{ user_service_id: string }>((from, to) =>
            supabase.from("deletion_requests").select("user_service_id").eq("user_id", userId).order("id").range(from, to),
        ),
    ]);
    const requested = new Set(deletions.map((d) => d.user_service_id));
    return { ...countUserServices(rows, requested, now), deletionMix: countDeletionMix(rows, requested) };
}

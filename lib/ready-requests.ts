// The first deletion requests we suggest: accounts GhostSweep can email the company about, that the user
// hasn't used in over a year, with nothing to lose that we know of. Riskiest first. Only a suggestion:
// the send dialog still shows every email and asks for consent before anything goes out.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isAccountRow, isUnused, unusedCutoff } from "@/lib/account-risk";
import { loadUserBreaches } from "@/lib/breaches";
import { deletionRoute, type RoutePlaybook } from "@/lib/deletion-route";
import { loadCandidates, safetyWarnings, type Candidate, type ValueForService } from "@/lib/deletion-requests-v2";
import { VALUE_TOTAL_COLUMNS } from "@/lib/found-values";
import type { PlanId } from "@/lib/plans";
import { protectedReason } from "@/lib/protected-senders";
import { accountRisk, breachesByService, compareAccountRisk, riskInputOf, type RiskBreach } from "@/lib/risk-score";
import { fetchAllRows } from "@/lib/user-counts";

/** Few enough to read every email before approving them. */
export const READY_BATCH = 10;
/** Look at this many of the riskiest matches: some turn out to have money in them or no mailbox. */
const SHORTLIST = 60;

type Service = {
    category: string | null;
    domain: string | null;
    service_deletion_playbooks: RoutePlaybook | RoutePlaybook[] | null;
};
export type ReadySource = {
    id: string;
    service_id: string | null;
    is_spam: boolean | null;
    is_account: boolean | null;
    is_whitelisted: boolean | null;
    status: string | null;
    source: string | null;
    first_seen_at: string | null;
    last_seen_at: string | null;
    services: Service | Service[] | null;
};

export type ReadyAccount = {
    id: string;
    name: string;
    domain: string | null;
    logo_url: string | null;
    /** Why it's worth deleting (lib/risk-score) */
    reason: string;
};

export type ReadyResponse = {
    plan: PlanId;
    /** Deletion requests the user has already made */
    requested: number;
    hasAccounts: boolean;
    ready: ReadyAccount[];
};

const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

/** Unused accounts we have a trusted deletion address for, riskiest first, with why. */
export function shortlistReady(rows: ReadySource[], requested: Set<string>, breaches: Map<string, RiskBreach[]>, now: Date) {
    const cutoff = unusedCutoff(now);
    return rows
        .filter((r) => {
            const service = one(r.services);
            return (
                isAccountRow(r, service) &&
                !r.is_whitelisted &&
                r.status !== "deleted" &&
                !requested.has(r.id) &&
                // No last email means we don't know: don't suggest it
                r.last_seen_at !== null &&
                isUnused(r, cutoff) &&
                !protectedReason(service) &&
                deletionRoute(one(service?.service_deletion_playbooks), service?.domain) === "send"
            );
        })
        .map((r) => ({ id: r.id, last_seen_at: r.last_seen_at, risk: accountRisk(riskInputOf(r, r.services, breaches), now) }))
        .sort(compareAccountRisk)
        .slice(0, SHORTLIST);
}

/** Sendable now, or once the user allows sending from that inbox (the send dialog asks for it). */
export function canBeReady(c: Candidate): boolean {
    return c.eligible || c.code === "GMAIL_SEND_NOT_ALLOWED" || c.code === "OUTLOOK_SEND_NOT_ALLOWED";
}

export async function loadReadyRequests(
    supabase: SupabaseClient,
    userId: string,
    { limit = READY_BATCH, now = new Date() }: { limit?: number; now?: Date } = {},
): Promise<{ hasAccounts: boolean; ready: ReadyAccount[] }> {
    const [rows, requests, breaches] = await Promise.all([
        fetchAllRows<ReadySource>((from, to) =>
            supabase
                .from("user_services")
                .select("id, service_id, is_spam, is_account, is_whitelisted, status, source, first_seen_at, last_seen_at, services!inner(category, domain, service_deletion_playbooks(deletion_url, deletion_email, verified_at, email_status))")
                .eq("user_id", userId)
                .order("id")
                .range(from, to) as unknown as PromiseLike<{ data: ReadySource[] | null; error: unknown }>,
        ),
        fetchAllRows<{ user_service_id: string }>((from, to) =>
            supabase.from("deletion_requests").select("user_service_id").eq("user_id", userId).order("id").range(from, to),
        ),
        // Breaches only order the list; without them it's still right
        loadUserBreaches(supabase, userId).then((b) => b.links, (e) => {
            console.error("Couldn't load breaches for the suggested requests:", e);
            return [];
        }),
    ]);
    const hasAccounts = rows.some((r) => isAccountRow(r, one(r.services)));
    const shortlist = shortlistReady(rows, new Set(requests.map((r) => r.user_service_id)), breachesByService(breaches), now);
    if (shortlist.length === 0 || limit <= 0) return { hasAccounts, ready: [] };

    const candidates = (await loadCandidates(supabase, userId, shortlist.map((a) => a.id))).filter(canBeReady);
    const serviceIds = [...new Set(candidates.map((c) => c.service_id).filter((s): s is string => !!s))];
    const { data: values, error } = serviceIds.length
        ? await supabase.from("found_values").select(`service_id, ${VALUE_TOTAL_COLUMNS}`).eq("user_id", userId).in("service_id", serviceIds)
        : { data: [], error: null };
    // Without this we can't say there's nothing to lose
    if (error) throw error;

    const riskById = new Map(shortlist.map((a) => [a.id, a.risk]));
    return {
        hasAccounts,
        ready: candidates
            .filter((c) => safetyWarnings(c, (values ?? []) as unknown as ValueForService[], now).length === 0)
            .slice(0, limit)
            .map((c) => ({
                id: c.user_service_id,
                name: c.service_name,
                domain: c.domain,
                logo_url: c.logo_url,
                reason: riskById.get(c.user_service_id)?.reasons[0] ?? "",
            })),
    };
}

// Queueing scans: shared by "scan this inbox" (/api/sweep/run) and "Scan all" (/api/sweep/run-all),
// so both apply the same plan limits and never queue an inbox twice.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isIP } from "net";
import { resolvePlan } from "@/lib/entitlements";
import { ACTIVE_SWEEP_STATUSES, scanAllowance, type ConnectedInbox, type SweepRow } from "@/lib/sweep-queue";

export type ScanContext = {
    plan: "free" | "buster" | "pro" | "sentinel";
    connected: ConnectedInbox[];
    activeRows: SweepRow[];
    allowance: number;
    daysUntilReset: number;
};

/** The user's plan, connected inboxes, scans already queued or running, and how many more are allowed */
export async function loadScanContext(supabase: SupabaseClient, userId: string, now = new Date()): Promise<ScanContext> {
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    const [sub, gmail, microsoft, active, completed] = await Promise.all([
        supabase.from("user_subscriptions").select("current_plan, renews_at, scan_credits_remaining").eq("user_id", userId).maybeSingle(),
        supabase.from("gmail_accounts").select("gmail_address").eq("user_id", userId).order("created_at", { ascending: false }),
        supabase.from("microsoft_accounts").select("outlook_address").eq("user_id", userId).order("created_at", { ascending: false }),
        supabase.from("sweep_events").select("id, email, email_provider, status, progress").eq("user_id", userId).in("status", [...ACTIVE_SWEEP_STATUSES]),
        supabase.from("sweep_events").select("id").eq("user_id", userId).eq("status", "completed")
            .gte("completed_at", monthStart.toISOString()).lt("completed_at", nextMonthStart.toISOString()),
    ]);
    for (const r of [sub, gmail, microsoft, active, completed]) {
        if (r.error && r.error.code !== "PGRST116") throw r.error;
    }

    const plan = resolvePlan(sub.data) as ScanContext["plan"];
    const activeRows = (active.data ?? []) as SweepRow[];
    return {
        plan,
        connected: [
            ...(gmail.data ?? []).map((g: { gmail_address: string }) => ({ email: g.gmail_address, provider: "gmail" as const })),
            ...(microsoft.data ?? []).map((m: { outlook_address: string }) => ({ email: m.outlook_address, provider: "outlook" as const })),
        ],
        activeRows,
        allowance: scanAllowance({
            plan,
            scanCreditsRemaining: sub.data?.scan_credits_remaining,
            completedThisMonth: completed.data?.length ?? 0,
            active: activeRows.length,
        }),
        daysUntilReset: Math.ceil((nextMonthStart.getTime() - now.getTime()) / 86_400_000),
    };
}

/** City for the scan's location note; "Remote" when unknown. Never blocks for more than 3 seconds. */
export async function requestLocation(forwardedFor: string | null): Promise<string> {
    const ip = forwardedFor?.split(",")[0]?.trim() || "127.0.0.1";
    try {
        // Only a syntactically valid public IP goes in the lookup URL (no path injection)
        if (isIP(ip) !== 0 && ip !== "127.0.0.1" && ip !== "::1" && !ip.startsWith("192.168.") && !ip.startsWith("10.")) {
            const res = await fetch(`https://ipapi.co/${ip}/json/`, { signal: AbortSignal.timeout(3000) });
            if (res.ok) {
                const loc = await res.json();
                if (loc.city && !loc.error) return loc.region_code ? `${loc.city}, ${loc.region_code}` : loc.city;
            }
        }
    } catch (err) {
        console.warn("Failed to fetch user location:", err);
    }
    return "Remote";
}

/** Queues one scan per inbox. The worker runs a user's scans one at a time, oldest first. */
export async function queueSweeps(
    supabase: SupabaseClient,
    userId: string,
    inboxes: ConnectedInbox[],
    opts: { location: string; batchId?: string | null },
): Promise<{ id: string; email: string; email_provider: string }[]> {
    const startedAt = new Date().toISOString();
    const { data, error } = await supabase
        .from("sweep_events")
        .insert(inboxes.map((i) => ({
            user_id: userId,
            email_provider: i.provider,
            email: i.email,
            status: "pending",
            started_at: startedAt,
            location_text: opts.location,
            ...(opts.batchId ? { batch_id: opts.batchId } : {}),
        })))
        .select("id, email, email_provider");
    if (error) throw error;
    return data ?? [];
}

export const LIMIT_MESSAGE = (days: number) =>
    `Free users are limited to 1 scan per month. Your next scan will be available in ${days} day${days === 1 ? "" : "s"}. Upgrade to Pro for unlimited scans.`;

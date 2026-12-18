// Server-side plan resolution. Every API route that gates a paid feature should go through
// here so Buster, Pro and Annual (sentinel) users are treated the same everywhere.
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUSTER_CREDIT_DAYS, isPaidPlan, type PlanId } from "@/lib/plans";
import { allowanceSince, deletionAllowance, requestsLeft, type DeletionAllowance } from "@/lib/deletion-send-policy";

export type SubscriptionRow = {
    current_plan?: string | null;
    renews_at?: string | null;
    scan_credits_remaining?: number | null;
    last_payment_at?: string | null;
};

/**
 * Until when a Buster Pass owner's purchase still comes off their first Pro or Annual payment, or null.
 * The exact amount comes from Stripe at checkout; this only says whether the window is open.
 */
export function busterCreditUntil(row: SubscriptionRow | null | undefined, now = new Date()): string | null {
    if (resolvePlan(row) !== "buster" || !row?.last_payment_at) return null;
    const until = new Date(new Date(row.last_payment_at).getTime() + BUSTER_CREDIT_DAYS * 24 * 60 * 60 * 1000);
    return until > now ? until.toISOString() : null;
}

/** Effective plan for a user_subscriptions row (expired subscriptions count as free). */
export function resolvePlan(row: SubscriptionRow | null | undefined): PlanId {
    if (!row?.current_plan) return "free";

    // Buster is a one-time purchase — it never expires, even once credits run out
    if (row.current_plan === "buster") return "buster";

    if (row.current_plan === "pro" || row.current_plan === "sentinel") {
        const renewsAt = row.renews_at ? new Date(row.renews_at) : null;
        return renewsAt && renewsAt > new Date() ? row.current_plan : "free";
    }

    return "free";
}

export async function getUserPlan(supabase: SupabaseClient, userId: string) {
    const { data: row, error } = await supabase
        .from("user_subscriptions")
        .select("current_plan, renews_at, scan_credits_remaining, last_payment_at")
        .eq("user_id", userId)
        .maybeSingle();

    const plan = resolvePlan(row);
    return {
        plan,
        hasPaidAccess: isPaidPlan(plan),
        row: row as SubscriptionRow | null,
        error,
    };
}

/**
 * The user's deletion request allowance (Free 3 a month, Buster 10 per pass, Pro unlimited), how many
 * requests it has used, and how many are left (null: unlimited). Needs migration
 * 20261218000004_pro_deletions_ghost_report.sql (unlimited_deletion_requests).
 */
export async function loadDeletionAllowance(supabase: SupabaseClient, userId: string, now = new Date()) {
    const { data: row, error } = await supabase
        .from("user_subscriptions")
        .select("current_plan, renews_at, last_payment_at, unlimited_deletion_requests")
        .eq("user_id", userId)
        .maybeSingle();
    if (error) throw error;
    const plan = resolvePlan(row);
    const allowance: DeletionAllowance = deletionAllowance(plan, row, now);
    let used = 0;
    if (allowance.kind !== "unlimited") {
        const { count, error: countError } = await supabase
            .from("deletion_request_sends")
            .select("id", { count: "exact", head: true })
            .eq("user_id", userId)
            .eq("kind", "initial")
            .gte("created_at", allowanceSince(allowance).toISOString());
        if (countError) throw countError;
        used = count ?? 0;
    }
    return { plan, hasPaidAccess: isPaidPlan(plan), allowance, used, left: requestsLeft(allowance, used) };
}

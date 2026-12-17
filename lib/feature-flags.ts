// Server-only: feature flags for gradual rollouts, stored in public.feature_flags (service role only).
// A flag is on for a user when it's enabled and the user is on its allowlist or inside rollout_percent.
// The bucket is a hash of flag + user, so a user keeps the same answer as the percentage grows.
// ghostsweep-api reads the same table (src/utils/feature-flags.ts).
//
// FEATURE_FLAGS_ON / FEATURE_FLAGS_OFF (comma-separated keys) override the table, for development.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";

export const DELETION_REQUESTS_V2 = "deletion_requests_v2";

export type FlagRow = { enabled: boolean; rollout_percent: number; user_ids: string[] | null };

/** 0–99, stable for a flag and user (FNV-1a). */
export function flagBucket(key: string, userId: string): number {
    let h = 0x811c9dc5;
    for (const ch of `${key}:${userId}`) {
        h ^= ch.codePointAt(0)!;
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h % 100;
}

export function flagOnFor(key: string, flag: FlagRow | null | undefined, userId: string): boolean {
    if (!flag?.enabled) return false;
    if (flag.user_ids?.includes(userId)) return true;
    return flagBucket(key, userId) < Math.max(0, Math.min(100, flag.rollout_percent));
}

function envList(name: string): string[] {
    return (process.env[name] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

export async function isFeatureEnabled(key: string, userId: string, admin: SupabaseClient = createAdminClient()): Promise<boolean> {
    if (envList("FEATURE_FLAGS_OFF").includes(key)) return false;
    if (envList("FEATURE_FLAGS_ON").includes(key)) return true;

    const { data, error } = await admin
        .from("feature_flags")
        .select("enabled, rollout_percent, user_ids")
        .eq("key", key)
        .maybeSingle();
    if (error) {
        // Fail closed: a missing table or a bad query keeps everyone on today's flow
        console.error(`Feature flag ${key} lookup failed:`, error.message);
        return false;
    }
    return flagOnFor(key, data as FlagRow | null, userId);
}

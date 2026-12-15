import type { createClient } from "@/utils/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

// Ad conversion tracking counts a signup once per user: when they connect their first inbox ever.
// The OAuth callbacks call this just before inserting a new inbox and, if it's the first, add
// `signup=1` to the dashboard redirect, which sends the Reddit SignUp event (lib/reddit-pixel.ts).
// "Ever" comes from the *_connected notifications, which are never deleted, so a user who
// disconnects every inbox and connects again isn't counted twice.

/** True only if the user has no inbox connected now and has never connected one. Any error → false, so we never over-count. */
export async function isFirstInboxConnection(supabase: SupabaseServerClient, userId: string): Promise<boolean> {
    try {
        const [gmail, microsoft, history] = await Promise.all([
            supabase.from("gmail_accounts").select("user_id", { count: "exact", head: true }).eq("user_id", userId),
            supabase.from("microsoft_accounts").select("user_id", { count: "exact", head: true }).eq("user_id", userId),
            supabase
                .from("user_notifications")
                .select("user_id", { count: "exact", head: true })
                .eq("user_id", userId)
                .in("type", ["gmail_connected", "microsoft_connected"]),
        ]);
        return [gmail, microsoft, history].every((r) => !r.error && r.count === 0);
    } catch {
        return false;
    }
}

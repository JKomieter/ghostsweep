import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { Redis } from "@upstash/redis";
import { NextResponse } from "next/server";

// "Delete All Scanned Data" (Settings). What it removes and keeps is listed in lib/scanned-data.ts and
// shown to the user before they confirm.
//   1. Database: public.delete_scanned_data, one transaction (all or nothing)
//   2. Storage: the Privacy Report files, reports/{userId}/…
//   3. Redis: the cached email analysis kept to speed up rescans (it holds gift card codes)
// If 2 or 3 fail after 1 succeeded, the response says what's left instead of claiming success.

const REPORTS_BUCKET = "reports";

async function deleteReportFiles(userId: string): Promise<void> {
    const storage = createAdminClient().storage.from(REPORTS_BUCKET);
    const { data, error } = await storage.list(userId);
    if (error) throw error;
    const paths = (data ?? []).map((f) => `${userId}/${f.name}`);
    if (paths.length === 0) return;
    const { error: removeError } = await storage.remove(paths);
    if (removeError) throw removeError;
}

/** value-ai:{version}:{model}:{userId} and value-verify:{version}:{model}:{userId} (ghostsweep-api) */
async function deleteAnalysisCache(userId: string): Promise<void> {
    const redis = new Redis({ url: process.env.UPSTASH_REDIS_REST_URL!, token: process.env.UPSTASH_REDIS_REST_TOKEN! });
    for (const prefix of ["value-ai", "value-verify"]) {
        let cursor: string | number = 0;
        do {
            const [next, keys]: [string | number, string[]] = await redis.scan(cursor, { match: `${prefix}:*:*:${userId}`, count: 500 });
            if (keys.length > 0) await redis.del(...keys);
            cursor = next;
        } while (String(cursor) !== "0");
    }
}

export async function POST() {
    const supabase = await createClient();
    const {
        data: { user },
        error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
        if (userError) console.error("Error getting user:", userError);
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: counts, error } = await createAdminClient().rpc("delete_scanned_data", { p_user_id: user.id });
    if (error) {
        console.error("Error deleting scanned data:", error);
        return NextResponse.json({ error: "Couldn't delete your data. Nothing was deleted; please try again." }, { status: 500 });
    }

    const leftOver: string[] = [];
    const [reports, cache] = await Promise.allSettled([deleteReportFiles(user.id), deleteAnalysisCache(user.id)]);
    if (reports.status === "rejected") {
        console.error("Error deleting Privacy Report files:", reports.reason);
        leftOver.push("your downloadable Privacy Report");
    }
    if (cache.status === "rejected") {
        console.error("Error deleting cached email analysis:", cache.reason);
        leftOver.push("our cached analysis of your emails");
    }

    if (leftOver.length > 0) {
        return NextResponse.json(
            { success: false, deleted: counts, error: `Your scanned data was deleted, but we couldn't remove ${leftOver.join(" and ")}. Try again to finish.` },
            { status: 500 },
        );
    }
    return NextResponse.json({ success: true, deleted: counts });
}

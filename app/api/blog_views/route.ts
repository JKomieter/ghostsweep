import { NextRequest, NextResponse } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { countsAsView, parseSlug } from "@/lib/blog-views";
import { createAdminClient } from "@/utils/supabase/admin";
import { safeError } from "@/utils/safe-error";

const redis = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL!,
    token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

// Plenty for a reader, too few to push an article up the list
const viewRateLimit = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(30, "1 h"),
    prefix: "ratelimit:blog_views",
});

/**
 * Adds one view to an article (components/blog-view-counter.tsx). Only a total is kept: nothing about who
 * read it. Always answers 204, since the reader has nothing to do if counting fails.
 */
export async function POST(request: NextRequest) {
    const done = new NextResponse(null, { status: 204 });
    const slug = parseSlug(await request.json().catch(() => null));
    if (!slug || !countsAsView(request.headers)) return done;

    try {
        const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
        const { success } = await viewRateLimit.limit(ip);
        if (!success) return done;

        const { error } = await createAdminClient().rpc("record_blog_view", { p_slug: slug });
        if (error) console.error("[blog] Failed to count a view:", error.message);
    } catch (error) {
        console.error("[blog] Failed to count a view:", safeError(error));
    }
    return done;
}

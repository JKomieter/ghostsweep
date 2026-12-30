import { NextRequest, NextResponse } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { loadInboxBreaches, loadUserBreaches } from "@/lib/breaches";
import { isExcluded, loadExcludedDomains } from "@/lib/excluded-domains";
import { isSensitiveProfile } from "@/lib/sensitive-sites";
import { confirmedEmail, needsSignupCheck, readSignupCheck, runSignupCheck, summarizeExposure } from "@/lib/signup-breach-check";

// The sign-up address's breach check (lib/signup-breach-check).
//   GET: what we know, for the dashboard card. Never starts a check.
//   POST: runs the check if it's due. { force: true } is the card's "Check again" button.

const limiter = new Ratelimit({
    redis: new Redis({ url: process.env.UPSTASH_REDIS_REST_URL!, token: process.env.UPSTASH_REDIS_REST_TOKEN! }),
    limiter: Ratelimit.slidingWindow(6, "1 h"),
    prefix: "ratelimit:signup_breach_check",
});

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Throws on a database error: an unknown inbox must not look like "not connected". */
async function connectedEmails(supabase: Supabase, userId: string): Promise<string[]> {
    const [gmail, outlook] = await Promise.all([
        supabase.from("gmail_accounts").select("gmail_address").eq("user_id", userId),
        supabase.from("microsoft_accounts").select("outlook_address").eq("user_id", userId),
    ]);
    if (gmail.error) throw gmail.error;
    if (outlook.error) throw outlook.error;
    return [...(gmail.data ?? []).map((g) => g.gmail_address), ...(outlook.data ?? []).map((o) => o.outlook_address)].filter(Boolean);
}

/** Public profiles using their username, and whether that scan is still going. null: couldn't load. */
async function profileMatches(supabase: Supabase, userId: string): Promise<{ count: number; scanning: boolean } | null> {
    const [profiles, scan] = await Promise.all([
        supabase.from("shadow_profiles").select("profile_url").eq("user_id", userId).eq("status", "active"),
        supabase.from("shadow_scans").select("status").eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (profiles.error || scan.error) return null;
    return {
        count: (profiles.data ?? []).filter((p) => !isSensitiveProfile(p.profile_url)).length,
        scanning: ["starting", "scanning", "processing"].includes(scan.data?.status ?? ""),
    };
}

export async function GET() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const connected = await connectedEmails(supabase, user.id);
        const due = needsSignupCheck(user, connected);
        // The card is for people who haven't connected an inbox yet; after that the dashboard has more to say
        if (connected.length > 0) return NextResponse.json({ show: false, due, connected: true });

        const email = confirmedEmail(user);
        const status = readSignupCheck(user)?.status ?? null;
        const [linked, hidden, profiles] = await Promise.all([
            loadUserBreaches(supabase, user.id),
            loadExcludedDomains(supabase, user.id),
            profileMatches(supabase, user.id),
        ]);
        const others = await loadInboxBreaches(supabase, user.id, linked, (d) => isExcluded(d, hidden), email);
        const mine = [...linked.links.filter((l) => l.email?.toLowerCase() === email), ...others].flatMap((b) => (b.breach ? [b.breach] : []));

        return NextResponse.json({ show: email !== null, due, connected: false, email, status, exposure: summarizeExposure(mine), profiles });
    } catch (err) {
        console.error("signup-breach-check: couldn't load:", err);
        return NextResponse.json({ error: "Couldn't load your breach check" }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!confirmedEmail(user)) return NextResponse.json({ error: "Confirm your email address first." }, { status: 403 });

    const force = (await req.json().catch(() => null))?.force === true;
    try {
        const connected = await connectedEmails(supabase, user.id);
        const covered = connected.some((e) => e.toLowerCase() === confirmedEmail(user));
        if (covered || (!force && !needsSignupCheck(user, connected))) return NextResponse.json({ ran: false });

        const { success } = await limiter.limit(user.id);
        if (!success) return NextResponse.json({ error: "Too many checks. Please try again in an hour." }, { status: 429 });

        const ok = await runSignupCheck(createAdminClient(), user);
        return NextResponse.json({ ran: true, ok });
    } catch (err) {
        console.error("signup-breach-check: couldn't run:", err);
        return NextResponse.json({ error: "Couldn't check for breaches. Please try again." }, { status: 500 });
    }
}

// Domains that aren't the user's accounts to delete (lib/excluded-domains.ts):
// GET lists them; POST { user_service_id, reason } hides an account ("Not mine" / "This is my site")
// and remembers its domain; DELETE ?domain= undoes it (the next scan or import can find it again).
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { normalizeDomain, type ExclusionReason } from "@/lib/excluded-domains";

const REASONS: ExclusionReason[] = ["not_mine", "my_site"];

export async function GET() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { data, error } = await supabase
        .from("user_excluded_domains")
        .select("domain, reason, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
    if (error) return NextResponse.json({ error: "Couldn't load your hidden sites" }, { status: 500 });
    return NextResponse.json({ domains: data ?? [] });
}

export async function POST(req: NextRequest) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const reason = REASONS.includes(body.reason) ? (body.reason as ExclusionReason) : null;
    const userServiceId = typeof body.user_service_id === "string" ? body.user_service_id : null;
    if (!reason || !userServiceId) return NextResponse.json({ error: "user_service_id and reason are required" }, { status: 400 });

    // The account (RLS: only the user's own rows) and the service's domain
    const { data: row, error: rowError } = await supabase
        .from("user_services")
        .select("id, service_id, services ( domain, name )")
        .eq("id", userServiceId)
        .maybeSingle();
    if (rowError) return NextResponse.json({ error: "Couldn't find that account" }, { status: 500 });
    if (!row) return NextResponse.json({ error: "Account not found" }, { status: 404 });
    const service = Array.isArray(row.services) ? row.services[0] : row.services;
    const domain = normalizeDomain(service?.domain);
    if (!domain) return NextResponse.json({ error: "That account has no website to hide" }, { status: 400 });

    // A deletion request already went out for it: hiding it would lose track of the request
    const { data: requests, error: requestError } = await supabase
        .from("deletion_requests")
        .select("id")
        .eq("user_id", user.id)
        .eq("user_service_id", row.id)
        .limit(1);
    if (requestError) return NextResponse.json({ error: "Couldn't check deletion requests" }, { status: 500 });
    if ((requests ?? []).length > 0) {
        return NextResponse.json(
            { error: `You've already asked ${service?.name ?? domain} to delete this account, so it stays on your list.`, code: "HAS_DELETION_REQUEST" },
            { status: 409 },
        );
    }

    const { error: insertError } = await supabase
        .from("user_excluded_domains")
        .upsert({ user_id: user.id, domain, reason }, { onConflict: "user_id,domain" });
    if (insertError) return NextResponse.json({ error: "Couldn't hide that account" }, { status: 500 });

    // Off the list: every row for this service (any inbox or import). Breaches only show for listed accounts.
    const { error: deleteError } = await supabase
        .from("user_services")
        .delete()
        .eq("user_id", user.id)
        .eq("service_id", row.service_id);
    if (deleteError) return NextResponse.json({ error: "Couldn't hide that account" }, { status: 500 });

    return NextResponse.json({ ok: true, domain, reason });
}

export async function DELETE(req: NextRequest) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const domain = normalizeDomain(new URL(req.url).searchParams.get("domain"));
    if (!domain) return NextResponse.json({ error: "domain is required" }, { status: 400 });
    const { error } = await supabase.from("user_excluded_domains").delete().eq("user_id", user.id).eq("domain", domain);
    if (error) return NextResponse.json({ error: "Couldn't undo that" }, { status: 500 });
    return NextResponse.json({ ok: true, domain });
}

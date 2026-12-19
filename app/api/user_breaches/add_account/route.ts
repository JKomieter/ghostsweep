// POST /api/user_breaches/add_account { email_breach_id }: "Your email was in the X breach. We didn't
// find this account in your inbox" -> add it as an account, linked to that breach, so it gets a risk
// score and a way to delete it. Only for breaches HIBP lists with the company's website.
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { isExcluded, loadExcludedDomains, normalizeDomain } from "@/lib/excluded-domains";
import { nameFromDomain } from "@/lib/password-import";

export async function POST(req: NextRequest) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const id = typeof body.email_breach_id === "string" ? body.email_breach_id : null;
    if (!id) return NextResponse.json({ error: "email_breach_id is required" }, { status: 400 });

    // The user's own row (RLS), with the breach
    const { data: row, error } = await supabase
        .from("email_breaches")
        .select("id, email, breach_id, breach:breaches ( id, name, domain, raw )")
        .eq("id", id)
        .maybeSingle();
    if (error) return NextResponse.json({ error: "Couldn't find that breach" }, { status: 500 });
    if (!row) return NextResponse.json({ error: "Breach not found" }, { status: 404 });
    const breach = Array.isArray(row.breach) ? row.breach[0] : row.breach;
    const domain = normalizeDomain(breach?.domain);
    if (!domain) return NextResponse.json({ error: "This breach doesn't name the company's website, so it can't be added as an account." }, { status: 400 });
    if (isExcluded(domain, await loadExcludedDomains(supabase, user.id))) {
        return NextResponse.json({ error: `You hid ${domain}. Undo that in Settings first.` }, { status: 409 });
    }

    const admin = createAdminClient();
    try {
        // The company's service, or a new one named after the breach
        const title = (breach?.raw as { title?: string } | null)?.title || breach?.name || nameFromDomain(domain) || domain;
        const { error: upsertError } = await admin.from("services").upsert({ domain, name: title }, { onConflict: "domain", ignoreDuplicates: true });
        if (upsertError) throw upsertError;
        const { data: service, error: serviceError } = await admin.from("services").select("id, parent_service_id").eq("domain", domain).single();
        if (serviceError) throw serviceError;
        const serviceId = service.parent_service_id ?? service.id;

        const now = new Date().toISOString();
        const { error: addError } = await admin.from("user_services").upsert(
            {
                user_id: user.id,
                service_id: serviceId,
                source: "breach",
                email_provider: null,
                email: row.email,
                is_account: true,
                is_spam: false,
                is_whitelisted: false,
                email_count: 0,
                updated_at: now,
            },
            { onConflict: "user_id,service_id", ignoreDuplicates: true },
        );
        if (addError) throw addError;

        const { data: existing } = await admin.from("user_breaches").select("id").eq("user_id", user.id).eq("breach_id", row.breach_id).eq("service_id", serviceId).limit(1);
        if (!existing?.length) {
            const { error: linkError } = await admin.from("user_breaches").insert({ user_id: user.id, service_id: serviceId, breach_id: row.breach_id, email: row.email });
            if (linkError) throw linkError;
        }
        return NextResponse.json({ ok: true, service_id: serviceId, domain });
    } catch (e) {
        console.error("Add account from breach failed:", e);
        return NextResponse.json({ error: "Couldn't add that account. Try again." }, { status: 500 });
    }
}

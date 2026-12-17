// Deletion requests v2, steps 1–2: for the accounts the user picked, which ones GhostSweep can send a
// request for, what to warn them about first, and the full drafts. Sends nothing.
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { getUserPlan } from "@/lib/entitlements";
import { DELETION_REQUESTS_V2, isFeatureEnabled } from "@/lib/feature-flags";
import { VALUE_TOTAL_COLUMNS } from "@/lib/found-values";
import { JURISDICTION_LABEL, jurisdictionFor } from "@/lib/deletion-request-template";
import { MAX_REQUESTS_PER_BATCH, freeRequestsLeft, monthStartUtc, nextMonthStartUtc } from "@/lib/deletion-send-policy";
import { FREE_DELETION_REQUESTS_PER_MONTH } from "@/lib/plans";
import {
    CONSENT_TEXT,
    draftFor,
    loadCandidates,
    loadProfile,
    safetyWarnings,
    type ValueForService,
} from "@/lib/deletion-requests-v2";

function fail(status: number, error: string, code?: string) {
    return NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
}

export async function POST(req: NextRequest) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return fail(401, "Unauthorized");

    const admin = createAdminClient();
    if (!(await isFeatureEnabled(DELETION_REQUESTS_V2, user.id, admin))) return fail(404, "Not available", "FEATURE_OFF");

    let input: { user_service_ids?: unknown };
    try {
        input = await req.json();
    } catch {
        return fail(400, "Invalid JSON body");
    }
    const ids = Array.isArray(input.user_service_ids)
        ? [...new Set(input.user_service_ids.filter((v): v is string => typeof v === "string"))]
        : [];
    if (ids.length === 0) return fail(400, "Pick at least one account");
    if (ids.length > MAX_REQUESTS_PER_BATCH) return fail(400, `Pick up to ${MAX_REQUESTS_PER_BATCH} accounts at a time`);

    const now = new Date();
    try {
        const [candidates, profile, { hasPaidAccess }, used] = await Promise.all([
            loadCandidates(supabase, user.id, ids),
            loadProfile(supabase, user.id),
            getUserPlan(supabase, user.id),
            admin
                .from("deletion_request_sends")
                .select("id", { count: "exact", head: true })
                .eq("user_id", user.id)
                .eq("kind", "initial")
                .gte("created_at", monthStartUtc(now).toISOString()),
        ]);
        if (used.error) throw used.error;

        const serviceIds = [...new Set(candidates.map((c) => c.service_id).filter((s): s is string => !!s))];
        const { data: values, error: valuesError } = serviceIds.length
            ? await supabase
                  .from("found_values")
                  .select(`service_id, ${VALUE_TOTAL_COLUMNS}`)
                  .eq("user_id", user.id)
                  .in("service_id", serviceIds)
            : { data: [], error: null };
        // Warnings help; a failed lookup shouldn't block the user
        if (valuesError) console.error("Couldn't load values for the safety check:", valuesError);
        const valueRows = (values ?? []) as unknown as ValueForService[];

        const jurisdiction = jurisdictionFor(profile.country, profile.region);
        return NextResponse.json({
            accounts: candidates.map((c) => ({
                user_service_id: c.user_service_id,
                service_name: c.service_name,
                domain: c.domain,
                logo_url: c.logo_url,
                category: c.category,
                account_email: c.account_email,
                sender_provider: c.sender_provider,
                eligible: c.eligible,
                code: c.code ?? null,
                reason: c.reason ?? null,
                warnings: c.eligible ? safetyWarnings(c, valueRows, now) : [],
                draft: c.eligible ? { from: c.account_email, to: c.receiver, ...draftFor(c, profile) } : null,
            })),
            profile: { ...profile, jurisdiction, jurisdiction_label: JURISDICTION_LABEL[jurisdiction] },
            plan: {
                has_paid_access: hasPaidAccess,
                free_left: freeRequestsLeft(hasPaidAccess, used.count ?? 0),
                monthly_limit: hasPaidAccess ? null : FREE_DELETION_REQUESTS_PER_MONTH,
                resets_at: nextMonthStartUtc(now).toISOString(),
            },
            consent_text: CONSENT_TEXT,
        });
    } catch (e) {
        console.error("Deletion request preview failed:", e);
        return fail(500, "Couldn't prepare your requests");
    }
}

// Deletion requests v2, steps 1–2: for the accounts the user picked, which ones GhostSweep can send a
// request for, what to warn them about first, and the full drafts. Sends nothing.
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { loadDeletionAllowance } from "@/lib/entitlements";
import { DELETION_REQUESTS_V2, isFeatureEnabled } from "@/lib/feature-flags";
import { VALUE_TOTAL_COLUMNS } from "@/lib/found-values";
import { JURISDICTION_LABEL, jurisdictionFor } from "@/lib/deletion-request-template";
import { MAX_REQUESTS_PER_BATCH } from "@/lib/deletion-send-policy";
import {
    consentText,
    countSendableAccounts,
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
        const [candidates, profile, allowance] = await Promise.all([
            loadCandidates(supabase, user.id, ids),
            loadProfile(supabase, user.id),
            loadDeletionAllowance(supabase, user.id, now),
        ]);
        // On a limited plan, how many other accounts are ready for a request: the reason to upgrade
        const moreWaiting =
            allowance.left === null ? null : await countSendableAccounts(supabase, user.id, ids).catch((e) => {
                console.error("Couldn't count accounts waiting for a request:", e);
                return null;
            });
        const autoFollowUp = allowance.plan === "pro" || allowance.plan === "sentinel";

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
                plan: allowance.plan,
                has_paid_access: allowance.hasPaidAccess,
                // "monthly" (Free), "pass" (Buster), "unlimited" (Pro, and passes bought before the limit)
                allowance: allowance.allowance.kind,
                left: allowance.left,
                limit: allowance.allowance.kind === "unlimited" ? null : allowance.allowance.limit,
                resets_at: allowance.allowance.kind === "monthly" ? allowance.allowance.resetsAt.toISOString() : null,
                more_waiting: moreWaiting,
                // Pro: GhostSweep sends the follow-up itself if the company hasn't confirmed by the deadline
                auto_follow_up: autoFollowUp,
            },
            consent_text: consentText(false),
            consent_text_auto_follow_up: autoFollowUp ? consentText(true) : null,
        });
    } catch (e) {
        console.error("Deletion request preview failed:", e);
        return fail(500, "Couldn't prepare your requests");
    }
}

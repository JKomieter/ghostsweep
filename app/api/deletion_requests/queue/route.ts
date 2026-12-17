// Deletion requests v2, step 3: the user reviewed every email and ticked the consent box. Re-checks each
// account, takes the plan's allowance (Free 3 a month, Buster 10 per pass) in one atomic step, records the consent, and queues the
// requests with spaced-out send times. ghostsweep-api's send queue (src/deletion-queue.ts) sends them
// from the user's Gmail; nothing is sent here.
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { loadDeletionAllowance } from "@/lib/entitlements";
import { upgradeRequired } from "@/lib/free-preview";
import { DELETION_REQUESTS_V2, isFeatureEnabled } from "@/lib/feature-flags";
import {
    MAX_REQUESTS_PER_BATCH,
    allowanceExceededMessage,
    allowanceLimit,
    allowanceSince,
    requestsLeft,
    scheduleSends,
} from "@/lib/deletion-send-policy";
import { consentText, draftFor, loadCandidates, loadProfile } from "@/lib/deletion-requests-v2";

const MAX_SUBJECT = 300;
const MAX_BODY = 10_000;

function fail(status: number, error: string, code?: string, extra?: Record<string, unknown>) {
    return NextResponse.json({ error, ...(code ? { code } : {}), ...extra }, { status });
}

type Item = { user_service_id: string; subject: string; body: string };

function parseItems(raw: unknown): Item[] | string {
    if (!Array.isArray(raw) || raw.length === 0) return "Pick at least one account";
    if (raw.length > MAX_REQUESTS_PER_BATCH) return `Send up to ${MAX_REQUESTS_PER_BATCH} requests at a time`;
    const items: Item[] = [];
    const seen = new Set<string>();
    for (const r of raw) {
        const id = typeof r?.user_service_id === "string" ? r.user_service_id : "";
        const subject = typeof r?.subject === "string" ? r.subject.trim() : "";
        const body = typeof r?.body === "string" ? r.body.trim() : "";
        if (!id || seen.has(id)) return "Each account can only be in the list once";
        if (!subject || subject.length > MAX_SUBJECT) return `Each subject must be 1–${MAX_SUBJECT} characters`;
        if (body.length < 20 || body.length > MAX_BODY) return `Each message must be 20–${MAX_BODY} characters`;
        seen.add(id);
        items.push({ user_service_id: id, subject, body });
    }
    return items;
}

export async function POST(req: NextRequest) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return fail(401, "Unauthorized");

    const admin = createAdminClient();
    if (!(await isFeatureEnabled(DELETION_REQUESTS_V2, user.id, admin))) return fail(404, "Not available", "FEATURE_OFF");

    let input: { requests?: unknown; consent?: unknown; auto_follow_up?: unknown };
    try {
        input = await req.json();
    } catch {
        return fail(400, "Invalid JSON body");
    }
    if (input.consent !== true) return fail(400, "Tick the box to authorise GhostSweep to send these for you.", "CONSENT_REQUIRED");
    const items = parseItems(input.requests);
    if (typeof items === "string") return fail(400, items);

    const now = new Date();
    const ids = items.map((i) => i.user_service_id);

    // Re-check every account: the preview may be stale, and the client never picks the recipient
    let candidates;
    try {
        candidates = await loadCandidates(supabase, user.id, ids);
    } catch (e) {
        console.error("Couldn't load accounts to queue:", e);
        return fail(500, "Couldn't check your accounts");
    }
    if (candidates.length !== ids.length) return fail(404, "Account not found");
    const blocked = candidates.filter((c) => !c.eligible);
    if (blocked.length) {
        return fail(409, "Some of these can't be sent anymore. Go back and untick them.", "NOT_ELIGIBLE", {
            accounts: blocked.map((c) => ({ user_service_id: c.user_service_id, service_name: c.service_name, reason: c.reason })),
        });
    }

    // Free: 3 a month; Buster: 10 per pass; Pro: unlimited. The claim is all-or-nothing, so the user decides which to drop
    let allowance;
    try {
        allowance = await loadDeletionAllowance(supabase, user.id, now);
    } catch (e) {
        console.error("Couldn't load the deletion allowance:", e);
        return fail(500, "Couldn't queue your requests");
    }
    const since = allowanceSince(allowance.allowance);
    // Pro only, and only when the user left it ticked: the consent below then covers the follow-up too
    const autoFollowUp = (allowance.plan === "pro" || allowance.plan === "sentinel") && input.auto_follow_up !== false;
    const { data: claims, error: claimError } = await admin.rpc("claim_deletion_sends", {
        p_user: user.id,
        p_count: items.length,
        p_limit: allowanceLimit(allowance.allowance),
        p_since: since.toISOString(),
    });
    if (claimError) {
        console.error("Couldn't claim deletion sends:", claimError);
        return fail(500, "Couldn't queue your requests");
    }
    // A setof uuid function comes back from PostgREST as an array of strings
    const claimIds = (claims ?? []) as string[];
    if (claimIds.length !== items.length) {
        const { count } = await admin
            .from("deletion_request_sends")
            .select("id", { count: "exact", head: true })
            .eq("user_id", user.id)
            .eq("kind", "initial")
            .gte("created_at", since.toISOString());
        const left = requestsLeft(allowance.allowance, count ?? 0) ?? 0;
        return upgradeRequired(allowanceExceededMessage(allowance.allowance, left));
    }
    const releaseClaims = async () => {
        const { error } = await admin.from("deletion_request_sends").delete().in("id", claimIds).is("sent_at", null);
        if (error) console.error("Couldn't release deletion send claims:", error);
    };

    // Line up behind anything already booked from today on (UTC)
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const { data: booked, error: bookedError } = await supabase
        .from("deletion_requests")
        .select("scheduled_send_at")
        .eq("user_id", user.id)
        .gte("scheduled_send_at", todayStart.toISOString());
    if (bookedError) {
        await releaseClaims();
        console.error("Couldn't load booked sends:", bookedError);
        return fail(500, "Couldn't queue your requests");
    }
    const times = scheduleSends(items.length, now, (booked ?? []).map((b) => new Date(b.scheduled_send_at as string)));

    const { data: consent, error: consentError } = await admin
        .from("deletion_request_consents")
        .insert({ user_id: user.id, consent_text: consentText(autoFollowUp) })
        .select("id")
        .single();
    if (consentError || !consent) {
        await releaseClaims();
        console.error("Couldn't record consent:", consentError);
        return fail(500, "Couldn't queue your requests");
    }

    const profile = await loadProfile(supabase, user.id);
    const nowIso = now.toISOString();
    const rows = items.map((item, i) => {
        const c = candidates.find((x) => x.user_service_id === item.user_service_id)!;
        const template = draftFor(c, profile);
        return {
            user_id: user.id,
            user_service_id: item.user_service_id,
            flow_version: 2,
            deletion_method: "email",
            status: "queued",
            subject: item.subject,
            template_used: item.body,
            template_key: template.templateKey,
            jurisdiction: template.jurisdiction,
            sender_email: c.account_email,
            receiver_email: c.receiver,
            scheduled_send_at: times[i].toISOString(),
            consent_id: consent.id,
            auto_follow_up: autoFollowUp,
            // A fresh request: clear anything left from an earlier one for this account
            send_claimed_at: null,
            send_attempts: 0,
            send_error: null,
            sent_at: null,
            gmail_message_id: null,
            thread_id: null,
            legal_due_at: null,
            follow_up_due_at: null,
            follow_up_notified_at: null,
            no_reply_at: null,
            follow_up_count: 0,
            last_follow_up_at: null,
            next_follow_up_at: null,
            last_reply_at: null,
            last_reply_snippet: null,
            last_reply_message_id: null,
            last_reply_category: null,
            last_reply_check_at: null,
            completed_at: null,
            previous_status: null,
            updated_at: nowIso,
        };
    });

    const { data: saved, error: saveError } = await supabase
        .from("deletion_requests")
        .upsert(rows, { onConflict: "user_id,user_service_id" })
        .select("id, user_service_id, scheduled_send_at");
    if (saveError || !saved || saved.length !== rows.length) {
        await releaseClaims();
        await admin.from("deletion_request_consents").delete().eq("id", consent.id);
        console.error("Couldn't save queued deletion requests:", saveError);
        return fail(500, "Couldn't queue your requests");
    }

    // Tie each claim to its request (the send queue only sends requests that hold one) and the consent to all
    const links = await Promise.all(
        saved.map((r, i) => admin.from("deletion_request_sends").update({ deletion_request_id: r.id }).eq("id", claimIds[i])),
    );
    const linkError = links.find((l) => l.error)?.error;
    const { error: consentLinkError } = await admin
        .from("deletion_request_consents")
        .update({ request_ids: saved.map((r) => r.id) })
        .eq("id", consent.id);
    if (linkError || consentLinkError) {
        // Without the link the queue won't send them: say so rather than leave them stuck
        console.error("Couldn't link queued requests:", linkError ?? consentLinkError);
        await supabase
            .from("deletion_requests")
            .update({ status: "failed", send_error: "Couldn't be queued. Try again.", updated_at: nowIso })
            .in("id", saved.map((r) => r.id));
        await releaseClaims();
        return fail(500, "Couldn't queue your requests");
    }

    return NextResponse.json({ ok: true, queued: saved });
}

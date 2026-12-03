/* eslint-disable @typescript-eslint/no-explicit-any */
import sendEmail, { GmailSendError } from "@/utils/send_email";
import { createClient } from "@/utils/supabase/server";
import { getUserPlan } from "@/lib/entitlements";
import { upgradeRequired } from "@/lib/free-preview";
import { getGmailSender, GmailSenderError } from "@/lib/gmail-sender";
import { getThread, inboundSince, replyHeaders, type ThreadMessage } from "@/lib/gmail-thread";
import { NextRequest, NextResponse } from "next/server";

const ALLOWED_FOLLOWUP_STATUSES = ["sent", "received", "needs_verification", "in_progress"] as const;
const TERMINAL_STATUSES = ["completed", "failed", "expired"] as const;

const MAX_FOLLOWUPS = 3;

export async function POST(req: NextRequest) {
    const supabase = await createClient();

    const {
        data: { user },
        error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { hasPaidAccess } = await getUserPlan(supabase, user.id);
    if (!hasPaidAccess) return upgradeRequired("Follow-ups are available on Buster and Pro plans.");

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const deletion_request_id = body?.deletion_request_id as string | undefined;
    const providedBody = body?.body as string | undefined;

    if (!deletion_request_id) {
        return NextResponse.json({ error: "Missing field: deletion_request_id" }, { status: 400 });
    }

    // 👇 NEW: the dialog lets user edit, so the API must accept a body
    if (!providedBody || typeof providedBody !== "string" || providedBody.trim().length < 10) {
        return NextResponse.json(
            { error: "Missing field: body (follow-up message)" },
            { status: 400 }
        );
    }

    // 1) Load deletion request (must belong to user)
    const { data: deletionRequest, error: drError } = await supabase
        .from("deletion_requests")
        .select(
            "id, user_id, user_service_id, deletion_method, sender_email, receiver_email, template_used, status, follow_up_count, thread_id, sent_at, next_follow_up_at, last_follow_up_at, last_reply_check_at"
        )
        .eq("id", deletion_request_id)
        .eq("user_id", user.id)
        .maybeSingle();

    if (drError) {
        console.error("Failed to load deletion request:", drError);
        return NextResponse.json({ error: "Failed to load deletion request" }, { status: 500 });
    }

    if (!deletionRequest) {
        return NextResponse.json({ error: "Deletion request not found" }, { status: 404 });
    }

    // 2) Gatekeeping rules
    if ((TERMINAL_STATUSES as readonly string[]).includes(deletionRequest.status)) {
        return NextResponse.json({ error: "This deletion request is already resolved" }, { status: 400 });
    }

    if (!(ALLOWED_FOLLOWUP_STATUSES as readonly string[]).includes(deletionRequest.status)) {
        return NextResponse.json({ error: "You can’t follow up in the current request state" }, { status: 400 });
    }

    if ((deletionRequest.follow_up_count ?? 0) >= MAX_FOLLOWUPS) {
        return NextResponse.json({ error: "Maximum number of follow-ups reached" }, { status: 400 });
    }

    if (deletionRequest.deletion_method !== "email") {
        return NextResponse.json({ error: "Follow-ups are only available for email-based requests" }, { status: 400 });
    }

    if (!deletionRequest.receiver_email) {
        return NextResponse.json({ error: "Missing receiver email for this request" }, { status: 400 });
    }

    // If you rely on threading, require it
    if (!deletionRequest.thread_id) {
        return NextResponse.json({ error: "This request has no email thread to follow up on" }, { status: 400 });
    }

    // Ensure original send happened (prevents “follow up before send”)
    if (!deletionRequest.sent_at) {
        return NextResponse.json({ error: "Send the initial deletion request before following up" }, { status: 400 });
    }

    // 4) Load the service name for the subject line
    const { data: userService, error: usErr } = await supabase
        .from("user_services")
        .select("id, service_id, service:services(id, name, domain)")
        .eq("id", deletionRequest.user_service_id)
        .eq("user_id", user.id)
        .maybeSingle();

    if (usErr) {
        console.error("Failed to load user_service:", usErr);
        return NextResponse.json({ error: "Failed to load service" }, { status: 500 });
    }

    if (!userService?.service_id) {
        return NextResponse.json({ error: "Service not found for this request" }, { status: 400 });
    }

    // 5) Send from the mailbox the original request came from (thread IDs belong to one mailbox)
    if (!deletionRequest.sender_email) {
        return NextResponse.json({ error: "This request wasn't sent from GhostSweep, so it can't be followed up here" }, { status: 400 });
    }

    let sender: { gmailAddress: string; accessToken: string };
    try {
        sender = await getGmailSender(supabase, user.id, deletionRequest.sender_email);
    } catch (e) {
        if (e instanceof GmailSenderError) {
            return NextResponse.json({ error: e.message, code: e.code }, { status: 400 });
        }
        console.error("Failed to load Gmail sender:", e);
        return NextResponse.json({ error: "Failed to load Gmail connection" }, { status: 500 });
    }

    // 6) Build follow-up email (NOW uses the edited body from the dialog)
    const serviceName =
        Array.isArray((userService as any).service) && (userService as any).service?.length
            ? (userService as any).service[0]?.name
            : ((userService as any).service as { name?: string } | undefined)?.name || "the service";

    const followUpNumber = (deletionRequest.follow_up_count ?? 0) + 1;

    // Read the thread: don't nudge a service that has answered, and reply in-thread
    let thread: ThreadMessage[] = [];
    try {
        thread = await getThread(sender.accessToken, deletionRequest.thread_id);
    } catch (e) {
        console.warn("Couldn't read deletion request thread, sending unthreaded:", e);
    }
    const seenUntil = Math.max(
        Date.parse(deletionRequest.last_follow_up_at || deletionRequest.sent_at || "") || 0,
        Date.parse(deletionRequest.last_reply_check_at || "") || 0,
    );
    if (inboundSince(thread, sender.gmailAddress, seenUntil).length > 0) {
        return NextResponse.json(
            { error: `${serviceName} has replied. Check your inbox before following up.`, code: "SERVICE_REPLIED" },
            { status: 409 }
        );
    }
    const reply = thread.length
        ? replyHeaders(thread)
        : { subject: `Follow-up: Data deletion request (${serviceName})`, inReplyTo: undefined, references: undefined };

    const followUpBody = providedBody.trim();

    // 7) Send the follow-up
    try {
        await sendEmail({
            accessToken: sender.accessToken,
            from: sender.gmailAddress,
            to: deletionRequest.receiver_email, // whoever received the original request
            subject: reply.subject,
            body: followUpBody,
            threadId: thread.length ? deletionRequest.thread_id : undefined,
            inReplyTo: reply.inReplyTo,
            references: reply.references,
        });
    } catch (e: any) {
        if (e instanceof GmailSendError && (e.status === 401 || e.status === 403)) {
            return NextResponse.json(
                { error: `Reconnect ${sender.gmailAddress} to give GhostSweep permission to send.`, code: "RECONNECT_GMAIL" },
                { status: 400 }
            );
        }
        console.error("sendEmail failed:", e);
        return NextResponse.json({ error: "Failed to send follow-up email" }, { status: 500 });
    }

    // 8) Update deletion request
    const now = new Date().toISOString();

    const { error: updErr } = await supabase
        .from("deletion_requests")
        .update({
            follow_up_count: followUpNumber,
            status: "sent",
            last_follow_up_at: now,
            updated_at: now,
            next_follow_up_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // e.g., 7 days later
        })
        .eq("id", deletionRequest.id)
        .eq("user_id", user.id);

    if (updErr) {
        console.error("Failed to update deletion request after follow-up:", updErr);
        return NextResponse.json(
            { ok: true, warning: "Follow-up sent, but status update failed" },
            { status: 200 }
        );
    }

    return NextResponse.json(
        {
            ok: true,
            deletion_request_id: deletionRequest.id,
            follow_up_count: followUpNumber,
            status: "sent",
        },
        { status: 200 }
    );
}
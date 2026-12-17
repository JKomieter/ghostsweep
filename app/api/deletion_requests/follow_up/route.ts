/* eslint-disable @typescript-eslint/no-explicit-any */
import sendEmail, { GmailSendError } from "@/utils/send_email";
import { createClient } from "@/utils/supabase/server";
import { getUserPlan } from "@/lib/entitlements";
import { upgradeRequired } from "@/lib/free-preview";
import { getGmailSender, GmailSenderError } from "@/lib/gmail-sender";
import { getThread, inboundSince, replyHeaders, type ThreadMessage } from "@/lib/gmail-thread";
import { getConversation, getOutlookSender, GraphSendError, OutlookSenderError, sendOutlookFollowUp } from "@/lib/outlook-sender";
import { createAdminClient } from "@/utils/supabase/admin";
import { buildFollowUpEmail, type Jurisdiction } from "@/lib/deletion-request-template";
import { loadOutlookAddresses, loadProfile, requestSenderProvider } from "@/lib/deletion-requests-v2";
import { NextRequest, NextResponse } from "next/server";

const ALLOWED_FOLLOWUP_STATUSES = ["sent", "received", "needs_verification", "in_progress"] as const;
const TERMINAL_STATUSES = ["completed", "failed", "expired"] as const;

const MAX_FOLLOWUPS = 3;

/** v2 (flow_version 2): one follow-up, offered once it's due, on every plan. Undefined means it can be sent. */
function v2FollowUpBlocked(r: { status: string; follow_up_count: number | null; follow_up_due_at: string | null }, now: Date) {
    if (r.status !== "sent") return "You can follow up while they haven't replied yet.";
    if ((r.follow_up_count ?? 0) >= 1) return "You've already followed up on this request.";
    if (!r.follow_up_due_at || Date.parse(r.follow_up_due_at) > now.getTime()) return "It's too early to follow up. We'll let you know when it's time.";
    return undefined;
}

/** v2: the follow-up draft to preview before sending (it goes in the original thread). */
export async function GET(req: NextRequest) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const id = new URL(req.url).searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

    const { data: r } = await supabase
        .from("deletion_requests")
        .select("id, status, flow_version, follow_up_count, follow_up_due_at, sent_at, legal_due_at, jurisdiction, subject, sender_email, receiver_email, user_service:user_services(service:services(name))")
        .eq("id", id)
        .eq("user_id", user.id)
        .maybeSingle();
    if (!r) return NextResponse.json({ error: "Deletion request not found" }, { status: 404 });
    if (r.flow_version !== 2 || !r.sent_at) return NextResponse.json({ error: "No follow-up draft for this request" }, { status: 400 });

    const now = new Date();
    const blocked = v2FollowUpBlocked(r, now);
    if (blocked) return NextResponse.json({ error: blocked }, { status: 400 });

    const us = (Array.isArray(r.user_service) ? r.user_service[0] : r.user_service) as any;
    const service = Array.isArray(us?.service) ? us.service[0] : us?.service;
    const serviceName = service?.name || "the service";
    const profile = await loadProfile(supabase, user.id);
    const { body } = buildFollowUpEmail({
        serviceName,
        accountEmail: r.sender_email,
        fullName: profile.full_name,
        country: profile.country,
        region: profile.region,
        jurisdiction: (r.jurisdiction as Jurisdiction | null) ?? null,
        sentAt: new Date(r.sent_at),
        legalDueAt: r.legal_due_at ? new Date(r.legal_due_at) : null,
        now,
    });
    const base = r.subject?.trim() || "Data deletion request";
    return NextResponse.json({
        from: r.sender_email,
        to: r.receiver_email,
        subject: /^re:/i.test(base) ? base : `Re: ${base}`,
        body,
    });
}

export async function POST(req: NextRequest) {
    const supabase = await createClient();

    const {
        data: { user },
        error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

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
            "id, user_id, user_service_id, deletion_method, sender_email, receiver_email, template_used, status, follow_up_count, thread_id, gmail_message_id, subject, sent_at, next_follow_up_at, last_follow_up_at, last_reply_check_at, flow_version, follow_up_due_at"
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

    // 2) Gatekeeping rules. v2 follow-ups are on every plan (one per request); v1 ones need a paid plan.
    const isV2 = deletionRequest.flow_version === 2;
    if (isV2) {
        const blocked = v2FollowUpBlocked(deletionRequest, new Date());
        if (blocked) return NextResponse.json({ error: blocked }, { status: 400 });
    } else {
        const { hasPaidAccess } = await getUserPlan(supabase, user.id);
        if (!hasPaidAccess) return upgradeRequired("Follow-ups are available on Buster and Pro plans.");
    }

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

    // If you rely on threading, require it. (A v2 Outlook request may not have its conversation id yet: its
    // follow-up then goes out as a new email.)
    if (!deletionRequest.thread_id && !isV2) {
        return NextResponse.json({ error: "This request has no email thread to follow up on" }, { status: 400 });
    }

    // Ensure original send happened (prevents “follow up before send”)
    if (!deletionRequest.sent_at) {
        return NextResponse.json({ error: "Send the initial deletion request before following up" }, { status: 400 });
    }

    // 4) Load the service name for the subject line
    const { data: userService, error: usErr } = await supabase
        .from("user_services")
        .select("id, service_id, email_provider, service:services(id, name, domain)")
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

    const serviceName =
        Array.isArray((userService as any).service) && (userService as any).service?.length
            ? (userService as any).service[0]?.name
            : ((userService as any).service as { name?: string } | undefined)?.name || "the service";
    const followUpNumber = (deletionRequest.follow_up_count ?? 0) + 1;
    const followUpBody = providedBody.trim();

    // v2: take the follow-up before sending, so it can't go out twice: Pro's automatic follow-ups
    // (ghostsweep-api) claim it the same way
    if (isV2 && !(await claimV2FollowUp(supabase, deletionRequest.id, user.id))) {
        return NextResponse.json({ error: "This request has already been followed up.", code: "ALREADY_FOLLOWED_UP" }, { status: 409 });
    }
    const outcome = await (async (): Promise<{ id: string | null } | NextResponse> => {
        let sentFollowUp: { id: string | null };
        // v2 requests for accounts found in Outlook were sent from that Outlook address
        const provider = requestSenderProvider(
            isV2 ? 2 : 1,
            (userService as any).email_provider,
            deletionRequest.sender_email,
            isV2 ? await loadOutlookAddresses(supabase, user.id) : new Set(),
        );
        if (provider === "outlook") {
            const sent = await sendFromOutlook(supabase, user.id, deletionRequest, serviceName, followUpBody);
            if (sent instanceof NextResponse) return sent;
            sentFollowUp = sent;
        } else {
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

            // 6) Read the thread: don't nudge a service that has answered, and reply in-thread
            let thread: ThreadMessage[] = [];
            try {
                if (deletionRequest.thread_id) thread = await getThread(sender.accessToken, deletionRequest.thread_id);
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

            // 7) Send the follow-up
            try {
                sentFollowUp = await sendEmail({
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
        }
        return sentFollowUp;
    })();
    if (outcome instanceof NextResponse) {
        if (isV2) await releaseV2FollowUp(supabase, deletionRequest.id, user.id);
        return outcome;
    }
    const sentFollowUp = outcome;

    // 8) Update deletion request
    const now = new Date().toISOString();

    const { error: updErr } = await supabase
        .from("deletion_requests")
        .update({
            follow_up_count: followUpNumber,
            status: "sent",
            last_follow_up_at: now,
            updated_at: now,
            // v2: no automatic follow-ups; the daily job marks it "No reply" 15 days from now if they stay silent
            next_follow_up_at: isV2 ? null : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // e.g., 7 days later
        })
        .eq("id", deletionRequest.id)
        .eq("user_id", user.id);

    if (isV2) {
        const { error: logErr } = await createAdminClient().from("deletion_request_sends").insert({
            user_id: user.id,
            deletion_request_id: deletionRequest.id,
            kind: "follow_up",
            sent_at: now,
            gmail_message_id: sentFollowUp.id ?? null,
        });
        if (logErr) console.error("Couldn't log the follow-up send:", logErr);
    }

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
/** v2 follow-up from Outlook: check the conversation for a reply, then reply to the original message. */
async function sendFromOutlook(
    supabase: any,
    userId: string,
    r: { sender_email: string; receiver_email: string; thread_id: string | null; gmail_message_id: string | null; subject: string | null; sent_at: string | null; last_follow_up_at: string | null; last_reply_check_at: string | null },
    serviceName: string,
    body: string,
): Promise<{ id: string | null } | NextResponse> {
    let sender: { outlookAddress: string; accessToken: string };
    try {
        sender = await getOutlookSender(supabase, userId, r.sender_email);
    } catch (e) {
        if (e instanceof OutlookSenderError) return NextResponse.json({ error: e.message, code: e.code }, { status: 400 });
        console.error("Failed to load Outlook sender:", e);
        return NextResponse.json({ error: "Failed to load Outlook connection" }, { status: 500 });
    }

    if (r.thread_id) {
        try {
            const conversation = await getConversation(sender.accessToken, r.thread_id);
            const seenUntil = Math.max(Date.parse(r.last_follow_up_at || r.sent_at || "") || 0, Date.parse(r.last_reply_check_at || "") || 0);
            if (inboundSince(conversation, sender.outlookAddress, seenUntil).length > 0) {
                return NextResponse.json(
                    { error: `${serviceName} has replied. Check your inbox before following up.`, code: "SERVICE_REPLIED" },
                    { status: 409 },
                );
            }
        } catch (e) {
            console.warn("Couldn't read the Outlook conversation, sending anyway:", e);
        }
    }

    const base = r.subject?.trim() || "Data deletion request";
    try {
        return await sendOutlookFollowUp(sender.accessToken, {
            to: r.receiver_email,
            subject: /^re:/i.test(base) ? base : `Re: ${base}`,
            body,
            replyToMessageId: r.gmail_message_id,
        });
    } catch (e) {
        if (e instanceof GraphSendError && (e.status === 401 || e.status === 403)) {
            return NextResponse.json(
                { error: `Allow GhostSweep to send from ${sender.outlookAddress} again, then follow up.`, code: "ALLOW_OUTLOOK_SEND" },
                { status: 400 },
            );
        }
        console.error("Outlook follow-up failed:", e);
        return NextResponse.json({ error: "Failed to send follow-up email" }, { status: 500 });
    }
}

/** Take a v2 request's one follow-up (only while it's still "sent" with none). False when it's already taken. */
async function claimV2FollowUp(supabase: any, id: string, userId: string): Promise<boolean> {
    const now = new Date().toISOString();
    const { data, error } = await supabase
        .from("deletion_requests")
        .update({ follow_up_count: 1, last_follow_up_at: now, updated_at: now })
        .eq("id", id)
        .eq("user_id", userId)
        .eq("status", "sent")
        .eq("follow_up_count", 0)
        .select("id");
    if (error) {
        console.error("Couldn't claim the follow-up:", error);
        return false;
    }
    return (data ?? []).length === 1;
}

/** Nothing was sent: give the follow-up back. */
async function releaseV2FollowUp(supabase: any, id: string, userId: string) {
    const { error } = await supabase
        .from("deletion_requests")
        .update({ follow_up_count: 0, last_follow_up_at: null, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", userId)
        .eq("follow_up_count", 1);
    if (error) console.error("Couldn't release the follow-up claim:", error);
}

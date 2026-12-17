// Sends a deletion request from the user's own Gmail and records it, so follow-ups
// (ghostsweep-api scripts/send-deletion-follow.ts) and reply tracking can pick it up.
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import sendEmail, { GmailSendError } from "@/utils/send_email";
import { getUserPlan } from "@/lib/entitlements";
import { upgradeRequired } from "@/lib/free-preview";
import { getGmailSender, GmailSenderError } from "@/lib/gmail-sender";
import { canSendTo, emailTrust } from "@/lib/playbook-trust";

const MAX_SUBJECT = 300;
const MAX_BODY = 10_000;
const FIRST_FOLLOW_UP_DAYS = 7; // matches FOLLOW_UP_SCHEDULE[0] in send-deletion-follow.ts
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(status: number, error: string, code?: string) {
    return NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
}

/** True when a request is already under way, so sending again would duplicate it. */
function isActive(row: { status: string | null; deletion_method: string | null }) {
    if (["sent", "received", "needs_verification", "completed"].includes(row.status ?? "")) return true;
    return row.status === "in_progress" && row.deletion_method === "email";
}

export async function POST(req: NextRequest) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return fail(401, "Unauthorized");

    let input: { user_service_id?: unknown; subject?: unknown; body?: unknown };
    try {
        input = await req.json();
    } catch {
        return fail(400, "Invalid JSON body");
    }

    const userServiceId = typeof input.user_service_id === "string" ? input.user_service_id : "";
    const subject = typeof input.subject === "string" ? input.subject.trim() : "";
    const body = typeof input.body === "string" ? input.body.trim() : "";

    if (!userServiceId) return fail(400, "Missing user_service_id");
    if (!subject || subject.length > MAX_SUBJECT) return fail(400, `Subject must be 1–${MAX_SUBJECT} characters`);
    if (body.length < 20 || body.length > MAX_BODY) return fail(400, `Message must be 20–${MAX_BODY} characters`);

    // Free users get one send, follow-ups included; it's claimed just before sending
    const { hasPaidAccess } = await getUserPlan(supabase, user.id);
    if (!hasPaidAccess && (await freeSendUsed(user.id))) {
        return upgradeRequired("You've used your free deletion request. Upgrade to Buster or Pro and we'll send the rest for you.");
    }

    // The service must belong to this user; it also tells us which mailbox the account uses
    const { data: userService } = await supabase
        .from("user_services")
        .select("id, service_id, email, email_provider, services(domain)")
        .eq("id", userServiceId)
        .eq("user_id", user.id)
        .maybeSingle();
    if (!userService) return fail(404, "Account not found");

    // A null provider is an account imported from a password manager: the Gmail lookup below checks its address
    if ((userService.email_provider && userService.email_provider !== "gmail") || !userService.email) {
        return fail(400, "GhostSweep can only send from Gmail for now. Open the draft in your email app instead.", "SENDER_NOT_CONNECTED");
    }

    const { data: existing } = await supabase
        .from("deletion_requests")
        .select("status, deletion_method")
        .eq("user_id", user.id)
        .eq("user_service_id", userServiceId)
        .maybeSingle();
    if (existing && isActive(existing)) {
        return fail(409, existing.status === "completed" ? "This account is already marked as deleted." : "A deletion request for this account is already in progress.", "ALREADY_ACTIVE");
    }

    // The recipient always comes from the playbook, never from the client
    const { data: playbook } = await supabase
        .from("service_deletion_playbooks")
        .select("deletion_email, verified_at, email_status")
        .eq("service_id", userService.service_id)
        .maybeSingle();
    const receiver = playbook?.deletion_email?.trim();
    if (!receiver || !EMAIL_RE.test(receiver)) {
        return fail(400, "We don't have a deletion email address for this service yet.", "NO_DELETION_EMAIL");
    }
    // Never send on the user's behalf to an address that bounced or that we can't vouch for
    const service = userService.services as { domain?: string | null } | { domain?: string | null }[] | null;
    const serviceDomain = (Array.isArray(service) ? service[0] : service)?.domain ?? null;
    const trust = emailTrust(playbook, serviceDomain);
    if (trust === "dead") {
        return fail(400, "That address doesn't take deletion requests. Use their deletion page or account settings instead.", "EMAIL_DEAD");
    }
    if (!canSendTo(trust)) {
        return fail(400, "We haven't confirmed this address belongs to the service, so we won't send from your Gmail. You can still send it yourself.", "UNTRUSTED_EMAIL");
    }

    let sender: { gmailAddress: string; accessToken: string };
    try {
        sender = await getGmailSender(supabase, user.id, userService.email);
    } catch (e) {
        if (e instanceof GmailSenderError) return fail(400, e.message, e.code);
        console.error("Failed to load Gmail sender:", e);
        return fail(500, "Couldn't load your Gmail connection");
    }

    // Claim the free send atomically, so two quick clicks can't both use it
    const usingFreeSend = !hasPaidAccess;
    if (usingFreeSend && !(await claimFreeSend(user.id))) {
        return upgradeRequired("You've used your free deletion request. Upgrade to Buster or Pro and we'll send the rest for you.");
    }

    let sent: { id?: string; threadId?: string };
    try {
        sent = await sendEmail({
            accessToken: sender.accessToken,
            from: sender.gmailAddress,
            to: receiver,
            subject,
            body,
        });
    } catch (e) {
        // Nothing went out: give the free send back
        if (usingFreeSend) await releaseFreeSend(user.id);
        if (e instanceof GmailSendError && (e.status === 401 || e.status === 403)) {
            return fail(400, `Reconnect ${sender.gmailAddress} to give GhostSweep permission to send.`, "RECONNECT_GMAIL");
        }
        console.error("Deletion request send failed:", e);
        return fail(502, "Gmail couldn't send the email. Try again in a moment.");
    }

    const now = new Date();
    const { data: deletionRequest, error: saveError } = await supabase
        .from("deletion_requests")
        .upsert(
            {
                user_id: user.id,
                user_service_id: userServiceId,
                deletion_method: "email",
                status: "sent",
                sent_at: now.toISOString(),
                sender_email: sender.gmailAddress,
                receiver_email: receiver,
                gmail_message_id: sent.id ?? null,
                thread_id: sent.threadId ?? null,
                template_used: body,
                // Fresh request: clear anything left from an earlier failed or expired one
                follow_up_count: 0,
                last_follow_up_at: null,
                next_follow_up_at: new Date(now.getTime() + FIRST_FOLLOW_UP_DAYS * 86_400_000).toISOString(),
                last_reply_at: null,
                last_reply_snippet: null,
                last_reply_message_id: null,
                completed_at: null,
                updated_at: now.toISOString(),
            },
            { onConflict: "user_id,user_service_id" },
        )
        .select("id, status, sent_at, next_follow_up_at, sender_email, receiver_email")
        .single();

    // Follow-ups for a free user run for this request only (send-deletion-follow.ts)
    if (usingFreeSend && deletionRequest) {
        const { error: linkError } = await createAdminClient()
            .from("user_subscriptions")
            .update({ free_send_request_id: deletionRequest.id })
            .eq("user_id", user.id);
        if (linkError) console.error("Couldn't record the free send's request:", linkError);
    }

    if (saveError) {
        // The email went out; say so, so the user doesn't send it twice
        console.error("Deletion request sent but not saved:", saveError, { userServiceId, messageId: sent.id });
        return NextResponse.json({ ok: true, warning: "Sent, but we couldn't save its status." });
    }

    return NextResponse.json({ ok: true, deletionRequest });
}

// The free send lives on user_subscriptions, which users can't write, so it's changed with the admin client.
async function freeSendUsed(userId: string): Promise<boolean> {
    const { data } = await createAdminClient()
        .from("user_subscriptions")
        .select("free_send_used_at")
        .eq("user_id", userId)
        .maybeSingle();
    return !!data?.free_send_used_at;
}

/** True when this call took the user's free send; false when it was already used. */
async function claimFreeSend(userId: string): Promise<boolean> {
    const { data, error } = await createAdminClient()
        .from("user_subscriptions")
        .update({ free_send_used_at: new Date().toISOString() })
        .eq("user_id", userId)
        .is("free_send_used_at", null)
        .select("user_id");
    if (error) {
        console.error("Couldn't claim free send:", error);
        return false;
    }
    return (data?.length ?? 0) > 0;
}

async function releaseFreeSend(userId: string) {
    const { error } = await createAdminClient()
        .from("user_subscriptions")
        .update({ free_send_used_at: null })
        .eq("user_id", userId)
        .is("free_send_request_id", null);
    if (error) console.error("Couldn't release free send:", error);
}

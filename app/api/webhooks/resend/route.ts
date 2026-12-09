import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { signatureValid } from "@/lib/email/webhook-signature";

// Bounces and spam complaints from Resend go onto our suppression list, so the email gate stops
// non-essential email to those addresses (our database is the source of truth; Resend also stops
// delivering to hard-bounced addresses on its side).
//
// Set up in Resend → Webhooks: endpoint https://ghostsweep.com/api/webhooks/resend, events
// email.bounced and email.complained, and put its signing secret in RESEND_WEBHOOK_SECRET.

type ResendEvent = {
    type?: string;
    data?: { to?: string[] | string; bounce?: { type?: string } };
};

export async function POST(req: NextRequest) {
    const body = await req.text();
    const valid = signatureValid(body, {
        id: req.headers.get("svix-id"),
        timestamp: req.headers.get("svix-timestamp"),
        signature: req.headers.get("svix-signature"),
    });
    if (!valid) return NextResponse.json({ message: "Invalid webhook signature" }, { status: 400 });

    let event: ResendEvent;
    try {
        event = JSON.parse(body);
    } catch {
        return NextResponse.json({ message: "Invalid payload" }, { status: 400 });
    }

    // Soft (transient) bounces, like a full mailbox, aren't a reason to stop emailing someone
    const reason =
        event.type === "email.complained" ? "complained"
        : event.type === "email.bounced" && event.data?.bounce?.type?.toLowerCase() !== "transient" ? "bounced"
        : null;
    if (!reason) return NextResponse.json({ received: true });

    const addresses = ([] as string[]).concat(event.data?.to ?? [])
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes("@"));
    if (addresses.length === 0) return NextResponse.json({ received: true });

    // A complaint outranks an earlier unsubscribe or bounce; a bounce doesn't overwrite a complaint
    const admin = createAdminClient();
    for (const email of addresses) {
        const { data: existing } = await admin.from("email_suppressions").select("reason").eq("email", email).maybeSingle();
        if (existing && (existing.reason === "complained" || existing.reason === reason)) continue;
        const { error } = await admin
            .from("email_suppressions")
            .upsert({ email, reason, source: `resend:${event.type}` }, { onConflict: "email" });
        if (error) {
            // 5xx makes Resend retry
            console.error("Suppression from Resend webhook failed:", error.message);
            return NextResponse.json({ message: "Could not record suppression" }, { status: 500 });
        }
    }
    console.log(`📭 Resend ${event.type}: ${addresses.length} address(es) suppressed (${reason})`);
    return NextResponse.json({ received: true });
}

import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";

// Unsubscribe by email address: the /home/unsubscribe form, and the address-based links in emails sent
// before signed links were everywhere. Turns off all non-essential email for that address straight away
// (public.email_unsubscribe_all): it works for people without an account, and clicking twice is fine.

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
    const body = (await req.json().catch(() => null)) as { email?: unknown } | null;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
        return NextResponse.json({ error: "Please provide a valid email address." }, { status: 400 });
    }

    const { error } = await createAdminClient().rpc("email_unsubscribe_all", {
        p_user_id: null,
        p_email: email,
        p_source: "unsubscribe-page",
    });
    if (error) {
        console.error("Unsubscribe failed:", error.message);
        return NextResponse.json({ error: "Failed to update preferences." }, { status: 500 });
    }
    return NextResponse.json({ success: true });
}

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { marketingAllowed } from "@/lib/email/marketing-consent";

// The signed-in user's email settings. Each category can be turned off; essential email (sign-in, billing,
// security, results of a scan you start) always sends. Writes go through the database functions the email
// gate reads (supabase/migrations/20261213000000_email_gate.sql), so a change applies to the very next send.

export type EmailPrefs = {
    /** Alerts and account notifications (when off, nothing but essential email about your account) */
    notifications: boolean;
    /** Instant email for urgent things (a new breach, a gift card about to expire) */
    instantAlerts: boolean;
    /** The monthly report (Pro) */
    digest: boolean;
    /** Tips, product updates and offers (opt-in for new accounts: lib/email/marketing-consent.ts) */
    marketing: boolean;
};

const KEYS = ["notifications", "instantAlerts", "digest", "marketing"] as const;

async function load(userId: string, userCreatedAt: string): Promise<EmailPrefs> {
    const admin = createAdminClient();
    const { data, error } = await admin
        .from("email_preferences")
        .select("notifications_opt_out_at, instant_alerts_opt_out_at, digest_opt_out_at, marketing_opt_out_at, marketing_opt_in_at")
        .eq("user_id", userId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    return {
        notifications: !data?.notifications_opt_out_at,
        instantAlerts: !data?.instant_alerts_opt_out_at,
        digest: !data?.digest_opt_out_at,
        marketing: marketingAllowed(data, userCreatedAt),
    };
}

async function currentUser() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    return user;
}

export async function GET() {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    try {
        return NextResponse.json(await load(user.id, user.created_at));
    } catch (err) {
        console.error("email-preferences read failed:", (err as Error).message);
        return NextResponse.json({ error: "Could not load email settings." }, { status: 500 });
    }
}

// Body: any subset of EmailPrefs, or { unsubscribeAll: true }
export async function PUT(req: NextRequest) {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

    const admin = createAdminClient();
    let error;
    if (body.unsubscribeAll === true) {
        ({ error } = await admin.rpc("email_unsubscribe_all", { p_user_id: user.id, p_email: null, p_source: "settings" }));
    } else {
        const change: Partial<EmailPrefs> = {};
        for (const k of KEYS) {
            if (body[k] === undefined) continue;
            if (typeof body[k] !== "boolean") {
                return NextResponse.json({ error: `${k} must be true or false` }, { status: 400 });
            }
            change[k] = body[k] as boolean;
        }
        if (Object.keys(change).length === 0) {
            return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
        }
        ({ error } = await admin.rpc("email_set_preferences", {
            p_user_id: user.id,
            p_notifications: change.notifications ?? null,
            p_instant_alerts: change.instantAlerts ?? null,
            p_digest: change.digest ?? null,
            p_marketing: change.marketing ?? null,
        }));
    }
    if (error) {
        console.error("email-preferences update failed:", error.message);
        return NextResponse.json({ error: "Could not save email settings." }, { status: 500 });
    }
    return NextResponse.json(await load(user.id, user.created_at));
}

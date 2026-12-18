import { createClient } from "@/utils/supabase/server";
import { isPaidPlan } from "@/lib/plans";
import { resolvePlan } from "@/lib/entitlements";
import { NextResponse } from "next/server";
import { loadUserBreaches } from "@/lib/breaches";

export async function GET() {
    const supabase = await createClient();

    // 1) Auth
    const {
        data: { user },
        error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // 2) Plan
    const { data: subscriptionData, error: subscriptionError } = await supabase
        .from("user_subscriptions")
        .select("current_plan, renews_at")
        .eq("user_id", user.id)
        .maybeSingle();

    if (subscriptionError) {
        console.error("Error fetching user subscription:", subscriptionError);
        return NextResponse.json(
            { error: "Internal Server Error", code: "SUBSCRIPTION_FETCH_ERROR" },
            { status: 500 }
        );
    }

    const currentPlan: "free" | "pro" = isPaidPlan(resolvePlan(subscriptionData)) ? "pro" : "free";

    // 3) The user's breaches: links to their own accounts only, plus whether the check ran
    // (lib/breaches.ts, shared with Settings, Accounts and account details)
    let result;
    try {
        result = await loadUserBreaches(supabase, user.id);
    } catch (err) {
        console.error("Error loading user breaches:", err);
        return NextResponse.json(
            { error: "Couldn't load breaches", code: "BREACHES_FETCH_ERROR" },
            { status: 500 }
        );
    }

    return NextResponse.json({
        userBreaches: result.links,
        total: result.count,
        check: result.check,
        gated: false,
        currentPlan,
    });
}

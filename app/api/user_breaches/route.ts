import { createClient } from "@/utils/supabase/server";
import { isPaidPlan } from "@/lib/plans";
import { resolvePlan } from "@/lib/entitlements";
import { NextResponse } from "next/server";
import { allBreachCount, loadInboxBreaches, loadUserBreaches, type InboxBreach } from "@/lib/breaches";
import { confirmedEmail, signupInboxCheck } from "@/lib/signup-breach-check";
import { isExcluded, loadExcludedDomains } from "@/lib/excluded-domains";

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
        result = await loadUserBreaches(supabase, user.id, signupInboxCheck(user));
    } catch (err) {
        console.error("Error loading user breaches:", err);
        return NextResponse.json(
            { error: "Couldn't load breaches", code: "BREACHES_FETCH_ERROR" },
            { status: 500 }
        );
    }

    // 4) Breaches for each connected address, and the sign-up address, with no matching account found (yet): shown separately,
    // with "Add as account". A failure here says so; it never looks like "no other breaches".
    let inboxBreaches: InboxBreach[] = [];
    let inboxBreachesError = false;
    try {
        const hidden = await loadExcludedDomains(supabase, user.id);
        inboxBreaches = await loadInboxBreaches(supabase, user.id, result, (d) => isExcluded(d, hidden), confirmedEmail(user));
    } catch (err) {
        console.error("Error loading breaches for connected addresses:", err);
        inboxBreachesError = true;
    }

    return NextResponse.json({
        userBreaches: result.links,
        inboxBreaches,
        inboxBreachesError,
        // Every breach HIBP lists for those addresses, account found or not (it used to count
        // only the ones linked to an account, so an address in 5 breaches could show 1). Unknown (null)
        // when the inbox breaches didn't load, rather than a count that leaves them out.
        total: inboxBreachesError ? null : allBreachCount(result.links, inboxBreaches),
        check: result.check,
        gated: false,
        currentPlan,
    });
}

// The accounts a paid user could send their first deletion requests for (lib/ready-requests). Sends nothing.
// ?first=1: only while they haven't made any request yet.
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { loadDeletionAllowance } from "@/lib/entitlements";
import { DELETION_REQUESTS_V2, isFeatureEnabled } from "@/lib/feature-flags";
import { READY_BATCH, loadReadyRequests, type ReadyResponse } from "@/lib/ready-requests";

export async function GET(req: NextRequest) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!(await isFeatureEnabled(DELETION_REQUESTS_V2, user.id, createAdminClient()))) {
        return NextResponse.json({ error: "Not available", code: "FEATURE_OFF" }, { status: 404 });
    }

    try {
        const [allowance, requests] = await Promise.all([
            loadDeletionAllowance(supabase, user.id),
            supabase.from("deletion_requests").select("id", { count: "exact", head: true }).eq("user_id", user.id),
        ]);
        if (requests.error) throw requests.error;
        const requested = requests.count ?? 0;
        const skip = !allowance.hasPaidAccess || (requested > 0 && req.nextUrl.searchParams.get("first") === "1");
        const found = skip
            ? { hasAccounts: false, ready: [] }
            : await loadReadyRequests(supabase, user.id, { limit: Math.min(READY_BATCH, allowance.left ?? READY_BATCH) });
        return NextResponse.json<ReadyResponse>({ plan: allowance.plan, requested, ...found });
    } catch (e) {
        console.error("Couldn't load suggested deletion requests:", e);
        return NextResponse.json({ error: "Couldn't load your accounts" }, { status: 500 });
    }
}

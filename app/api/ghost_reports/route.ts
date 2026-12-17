// GET /api/ghost_reports: the user's monthly ghost reports, newest first (Pro and Annual).
import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { getUserPlan } from "@/lib/entitlements";
import { upgradeRequired } from "@/lib/free-preview";

export async function GET() {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { plan } = await getUserPlan(supabase, user.id);
    if (plan !== "pro" && plan !== "sentinel") {
        return upgradeRequired("The monthly ghost report is part of Pro.");
    }

    const { data, error } = await supabase
        .from("ghost_reports")
        .select("id, period_start, period_end, data")
        .eq("user_id", user.id)
        .order("period_start", { ascending: false })
        .limit(24);
    if (error) {
        console.error("Couldn't load ghost reports:", error);
        return NextResponse.json({ error: "Couldn't load your reports" }, { status: 500 });
    }
    return NextResponse.json({ reports: data ?? [] });
}

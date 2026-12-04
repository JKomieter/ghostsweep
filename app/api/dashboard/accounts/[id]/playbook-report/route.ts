import { createClient } from "@/utils/supabase/server";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PLAYBOOK_REPORT_REASONS } from "@/lib/playbook-reports";

const Body = z.object({
    reason: z.enum(PLAYBOOK_REPORT_REASONS),
    note: z.string().trim().max(500).optional(),
});

/** "This didn't work": reports the deletion steps shown for one of the user's accounts. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const supabase = await createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid report" }, { status: 400 });

    const { id } = await params;
    // report_playbook checks the account is the user's and counts reports from different users
    const { data, error } = await supabase.rpc("report_playbook", {
        p_user_service_id: id,
        p_reason: parsed.data.reason,
        p_note: parsed.data.note ?? null,
    });
    if (error) {
        if (error.code === "P0002") return NextResponse.json({ error: "Account not found" }, { status: 404 });
        console.error("report_playbook failed:", error);
        return NextResponse.json({ error: "Couldn't send the report" }, { status: 500 });
    }
    return NextResponse.json(data, { status: 200 });
}

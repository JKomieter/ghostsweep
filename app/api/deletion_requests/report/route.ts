// GET /api/deletion_requests/report: the deletion report PDF (Pro and Annual). Every request GhostSweep
// sent or queued for the user, with dates, addresses, deadlines, follow-ups, replies and the outcome.
import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { getUserPlan } from "@/lib/entitlements";
import { upgradeRequired } from "@/lib/free-preview";
import { loadProfile } from "@/lib/deletion-requests-v2";
import { buildDeletionReport, type ReportRequest } from "@/lib/deletion-report";

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

export async function GET() {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { plan } = await getUserPlan(supabase, user.id);
    if (plan !== "pro" && plan !== "sentinel") {
        return upgradeRequired("The deletion report is part of Pro: a PDF record of every request you've sent and every reply.");
    }

    // Only requests that went out by email from GhostSweep (not accounts the user marked deleted themselves)
    const { data, error } = await supabase
        .from("deletion_requests")
        .select(
            "status, flow_version, sender_email, receiver_email, created_at, sent_at, jurisdiction, legal_due_at, follow_up_count, last_follow_up_at, last_reply_at, last_reply_category, completed_at, no_reply_at, user_service:user_services(service:services(name, domain))",
        )
        .eq("user_id", user.id)
        .eq("deletion_method", "email")
        .not("sender_email", "is", null)
        .order("sent_at", { ascending: false, nullsFirst: false })
        .limit(2000);
    if (error) {
        console.error("Couldn't load deletion requests for the report:", error);
        return NextResponse.json({ error: "Couldn't build your report" }, { status: 500 });
    }

    const requests: ReportRequest[] = (data ?? []).map((r) => {
        const service = one(one(r.user_service as unknown as { service: unknown })?.service as { name?: string; domain?: string } | null);
        return {
            service_name: service?.name || service?.domain || "Unknown company",
            domain: service?.domain ?? null,
            status: r.status as string,
            flow_version: r.flow_version as number | null,
            sender_email: r.sender_email,
            receiver_email: r.receiver_email,
            created_at: r.created_at,
            sent_at: r.sent_at,
            jurisdiction: r.jurisdiction,
            legal_due_at: r.legal_due_at,
            follow_up_count: r.follow_up_count,
            last_follow_up_at: r.last_follow_up_at,
            last_reply_at: r.last_reply_at,
            last_reply_category: r.last_reply_category,
            completed_at: r.completed_at,
            no_reply_at: r.no_reply_at,
        };
    });

    const profile = await loadProfile(supabase, user.id);
    const now = new Date();
    const pdf = await buildDeletionReport({ accountEmail: user.email ?? null, fullName: profile.full_name, generatedAt: now, requests });
    return new NextResponse(Buffer.from(pdf), {
        headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="ghostsweep-deletion-report-${now.toISOString().slice(0, 10)}.pdf"`,
            "Cache-Control": "private, no-store",
        },
    });
}

// app/api/deletion_requests/route.ts
// The user's deletion requests for the Deletions tab, with counts for its filters.
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { getUserPlan } from "@/lib/entitlements";
import { loadOutlookAddresses, requestSenderProvider } from "@/lib/deletion-requests-v2";

const DEFAULT_PAGE_SIZE = 20;

// PostgREST filters for each tab filter. "attention" mirrors needsAttention() in lib/deletion-status.ts.
// v2 requests (flow_version 2) also need the user when a reply came in, a follow-up is due, there was
// no reply, or the send failed.
function attentionOr(nowIso: string) {
    return (
        "status.eq.needs_verification," +
        "status.eq.no_reply," +
        "and(status.eq.failed,last_reply_category.in.(bounced,unmonitored,refused))," +
        "and(status.eq.failed,flow_version.eq.2)," +
        "and(status.eq.sent,follow_up_count.gte.3,next_follow_up_at.is.null)," +
        "and(flow_version.eq.2,status.eq.received)," +
        `and(flow_version.eq.2,status.eq.sent,follow_up_count.eq.0,follow_up_due_at.lte."${nowIso}")`
    );
}
const OPEN_STATUSES = ["queued", "sent", "received", "needs_verification", "in_progress"];

type Filter = "all" | "attention" | "open" | "done";

export async function GET(request: NextRequest) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const page = Math.max(parseInt(searchParams.get("page") ?? "1", 10) || 1, 1);
    const pageSize = Math.min(Math.max(parseInt(searchParams.get("pageSize") ?? String(DEFAULT_PAGE_SIZE), 10) || DEFAULT_PAGE_SIZE, 1), 50);
    const filterParam = searchParams.get("filter");
    const filter: Filter = filterParam === "attention" || filterParam === "open" || filterParam === "done" ? filterParam : "all";
    const from = (page - 1) * pageSize;
    const ATTENTION_OR = attentionOr(new Date().toISOString());

    // Only what the UI shows: no email bodies (template_used). v2 rows show Gmail's short snippet of a
    // reply until the user sets the outcome (it's cleared then).
    let query = supabase
        .from("deletion_requests")
        .select(
            `
      id,
      user_service_id,
      status,
      deletion_method,
      sender_email,
      receiver_email,
      sent_at,
      completed_at,
      created_at,
      updated_at,
      follow_up_count,
      last_follow_up_at,
      next_follow_up_at,
      last_reply_at,
      last_reply_category,
      last_reply_message_id,
      thread_id,
      gmail_message_id,
      flow_version,
      scheduled_send_at,
      send_error,
      legal_due_at,
      follow_up_due_at,
      no_reply_at,
      auto_follow_up,
      previous_status,
      last_reply_snippet,
      user_service:user_services (
        id,
        email_provider,
        service:services ( id, name, domain, logo_url )
      )
    `,
            { count: "exact" }
        )
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false })
        .range(from, from + pageSize - 1);

    if (filter === "attention") query = query.or(ATTENTION_OR);
    else if (filter === "open") query = query.in("status", OPEN_STATUSES);
    else if (filter === "done") query = query.eq("status", "completed");

    const countOf = (build: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => build(base());
    function base() {
        return supabase.from("deletion_requests").select("id", { count: "exact", head: true }).eq("user_id", user!.id);
    }

    const [list, all, attention, open, done, outlookAddresses, { plan }] = await Promise.all([
        query,
        countOf((q) => q),
        countOf((q) => q.or(ATTENTION_OR)),
        countOf((q) => q.in("status", OPEN_STATUSES)),
        countOf((q) => q.eq("status", "completed")),
        loadOutlookAddresses(supabase, user.id),
        getUserPlan(supabase, user.id),
    ]);
    // Automatic follow-ups only go out while the user is on Pro (ghostsweep-api checks the same)
    const onPro = plan === "pro" || plan === "sentinel";

    if (list.error) {
        console.error("Error fetching deletion requests:", list.error);
        return NextResponse.json({ error: "Failed to fetch deletion requests" }, { status: 500 });
    }

    return NextResponse.json({
        // v2 requests go out from the mailbox the account was found in: Gmail or Outlook
        requests: (list.data ?? []).map((r) => {
            const us = Array.isArray(r.user_service) ? r.user_service[0] : r.user_service;
            return {
                ...r,
                sender_provider: requestSenderProvider(r.flow_version, us?.email_provider, r.sender_email, outlookAddresses),
                auto_follow_up: !!r.auto_follow_up && onPro,
            };
        }),
        total: list.count ?? 0,
        page,
        pageSize,
        counts: {
            all: all.count ?? 0,
            attention: attention.count ?? 0,
            open: open.count ?? 0,
            done: done.count ?? 0,
        },
    });
}

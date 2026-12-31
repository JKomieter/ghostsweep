import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";
import { isAccountRow } from "@/lib/account-risk";
import { loadInboxBreaches, loadUserBreaches } from "@/lib/breaches";
import type { DeletionRequestState } from "@/lib/deletion-status";
import { isExcluded, loadExcludedDomains } from "@/lib/excluded-domains";
import { RECOVERABLE_VALUE_TYPES, VALUE_TOTAL_COLUMNS } from "@/lib/found-values";
import { isPaidPlan } from "@/lib/plans";
import { requestSenderProvider } from "@/lib/deletion-requests-v2";
import { confirmedEmail } from "@/lib/signup-breach-check";
import { loadScanContext } from "@/lib/sweep-start";
import { fetchAllRows } from "@/lib/user-counts";
import {
  expiringItems, foundBreaches, foundMoney, newSince, scanStatus, waitingRequests,
  type DatedBreach, type DatedValue, type FinishedScan, type WhatsNewResponse,
} from "@/lib/whats-new";

// What a returning user sees first on the dashboard (lib/whats-new). Same account, breach and money rules
// as the pages it links to. The last visit is only known to the browser, so this returns dated items.

type Named = { name: string | null; category: string | null; domain: string | null };
type AccountRow = {
  id: string; created_at: string; is_spam: boolean | null; is_account: boolean | null; status: string | null; source: string | null;
  services: Named | Named[] | null;
};
type RequestRow = DeletionRequestState & { id: string; sender_email: string | null; user_services: { email_provider: string | null; services: { name: string | null } | null } | null };

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const now = new Date();
  try {
    const [ctx, sub, finished] = await Promise.all([
      loadScanContext(supabase, user.id, now),
      supabase.from("user_subscriptions").select("scan_credits_remaining").eq("user_id", user.id).maybeSingle(),
      fetchAllRows<FinishedScan>((from, to) =>
        supabase.from("sweep_events").select("email, email_provider, completed_at").eq("user_id", user.id).eq("status", "completed")
          .not("completed_at", "is", null).order("completed_at", { ascending: false }).order("id").range(from, to)),
    ]);
    const paid = isPaidPlan(ctx.plan);
    const onPro = ctx.plan === "pro" || ctx.plan === "sentinel";
    const outlookAddresses = new Set(ctx.connected.filter((i) => i.provider === "outlook").map((i) => i.email.toLowerCase()));
    const scan = scanStatus({
      plan: ctx.plan, allowance: ctx.allowance, active: ctx.activeRows.length, credits: sub.data?.scan_credits_remaining,
      connected: ctx.connected, finished, now,
    });
    if (!scan) {
      return NextResponse.json<WhatsNewResponse>({ visitor: user.id, scanned: false, paid, accounts: [], breaches: [], money: [], waiting: [], scan: null });
    }
    const since = newSince(finished[finished.length - 1].completed_at, now);

    const [accounts, values, requests, linked, hidden, emailDates] = await Promise.all([
      fetchAllRows<AccountRow>((from, to) =>
        supabase.from("user_services").select("id, created_at, is_spam, is_account, status, source, services!inner(name, category, domain)")
          .eq("user_id", user.id).gt("created_at", since).order("id").range(from, to) as unknown as PromiseLike<{ data: AccountRow[] | null; error: unknown }>),
      fetchAllRows<DatedValue>((from, to) =>
        supabase.from("found_values").select(`id, created_at, expiry_date, service_name, ${VALUE_TOTAL_COLUMNS}`)
          .eq("user_id", user.id).eq("status", "active").in("type", [...RECOVERABLE_VALUE_TYPES])
          .order("id").range(from, to) as unknown as PromiseLike<{ data: DatedValue[] | null; error: unknown }>),
      fetchAllRows<RequestRow>((from, to) =>
        supabase.from("deletion_requests")
          .select("id, status, deletion_method, sent_at, follow_up_count, next_follow_up_at, last_reply_category, flow_version, scheduled_send_at, send_error, follow_up_due_at, no_reply_at, auto_follow_up, sender_email, user_services(email_provider, services(name))")
          .eq("user_id", user.id).neq("status", "completed").order("id").range(from, to) as unknown as PromiseLike<{ data: RequestRow[] | null; error: unknown }>),
      loadUserBreaches(supabase, user.id),
      loadExcludedDomains(supabase, user.id),
      fetchAllRows<{ id: string; first_seen_at: string }>((from, to) =>
        supabase.from("email_breaches").select("id, first_seen_at").eq("user_id", user.id).order("id").range(from, to)),
    ]);
    const inboxOnly = await loadInboxBreaches(supabase, user.id, linked, (d) => isExcluded(d, hidden), confirmedEmail(user));
    const seenAt = new Map(emailDates.map((r) => [r.id, r.first_seen_at]));

    const breachRows: DatedBreach[] = [
      ...linked.links.map((l) => ({ breach_id: l.breach_id, at: l.created_at, breach: l.breach })),
      ...inboxOnly.filter((b) => b.breach && seenAt.has(b.id)).map((b) => ({ breach_id: b.breach!.id, at: seenAt.get(b.id)!, breach: b.breach })),
    ];
    const found = accounts
      // Ones a scan found, still open: not those the user added from a breach or import
      .filter((r) => isAccountRow(r, r.services) && (r.source === null || r.source === "gmail") && r.status !== "deleted")
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return NextResponse.json<WhatsNewResponse>({
      visitor: user.id,
      scanned: true,
      paid,
      // Free users see a fixed preview of their accounts, so names outside it stay on the server
      accounts: found.map((r) => ({ at: r.created_at, name: paid ? (Array.isArray(r.services) ? r.services[0] : r.services)?.name ?? null : null })),
      breaches: foundBreaches(breachRows, since),
      money: foundMoney(values, since),
      waiting: [
        // Mailbox and automatic follow-ups worked out as the Deletions tab does (app/api/deletion_requests)
        ...waitingRequests(requests.map((r) => ({
          ...r,
          name: r.user_services?.services?.name ?? null,
          sender_provider: requestSenderProvider(r.flow_version, r.user_services?.email_provider, r.sender_email, outlookAddresses),
          auto_follow_up: !!r.auto_follow_up && onPro,
        }))),
        ...expiringItems(values, paid, now),
      ],
      scan,
    });
  } catch (error) {
    console.error("whats-new: failed to load", error);
    return NextResponse.json({ error: "Couldn't load what's new" }, { status: 500 });
  }
}

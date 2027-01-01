import { formatSum, hasTotal, sumMoney } from "@/lib/money";
import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";
import { RECOVERABLE_VALUE_TYPES, VALUE_TOTAL_COLUMNS, isCounted } from "@/lib/found-values";
import { isAccountRow, isNewsletterRow, isBreached, isUnused, unusedCutoff } from "@/lib/account-risk";
import { loadUserBreaches } from "@/lib/breaches";
import { fetchAllRows } from "@/lib/user-counts";
import { breachesByService, privacyScore as computePrivacyScore, riskInputOf, scoredAccount } from "@/lib/risk-score";
import { getUserPlan } from "@/lib/entitlements";
import { FREE_ACCOUNT_PREVIEW } from "@/lib/plans";
import { deletionRoute, type DeletionRoute, type RoutePlaybook } from "@/lib/deletion-route";
import { freePreviewIds, nextSteps, pointsWonBack, scoreGain } from "@/lib/next-steps";

// Cleanup progress for the dashboard: what the user has finished, what's left, and this month's wins.
// Uses the same account/risk rules as the Accounts page so the numbers line up.

export type ChecklistItem = {
  key: "connect" | "sweep" | "breached" | "unused" | "value" | "newsletters";
  label: string;
  done: number;
  total: number;
  href: string;
};

export type PlanItem = {
  id: string; // user_services id: /dashboard/accounts/[id]
  name: string;
  domain: string | null;
  logoUrl: string | null;
  level: "high" | "medium" | "low";
  /** Why it's risky, most important first (lib/risk-score) */
  reasons: string[];
  route: DeletionRoute;
  state: "open" | "requested" | "deleted" | "kept";
  /** Privacy Score points deleting it wins back (0 when unknown) */
  gain: number;
};

export type NextStepPlan = {
  isFree: boolean;
  step: number;
  steps: number;
  handled: number;
  total: number;
  done: boolean;
  /** Free only: open risky accounts outside the free preview */
  lockedRisky: number;
  /** Points the user's deletions have won back; null when breaches didn't load */
  pointsWonBack: number | null;
  items: PlanItem[];
};

export type ProgressResponse = {
  privacyScore: number | null;
  month: {
    accountsClosed: number;
    newslettersUnsubscribed: number;
    /** "$25 + £10", or null */ valueClaimed: string | null;
    riskReducedPercent: number; // share of this month's risky accounts the user has closed
  };
  checklist: ChecklistItem[];
  plan: NextStepPlan;
};

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  // Paged (PostgREST returns at most 1000 rows), so the score matches the Accounts page
  const servicesPage = (from: number, to: number) =>
    supabase
      .from("user_services")
      .select("id, service_id, is_spam, is_account, source, is_whitelisted, status, first_seen_at, last_seen_at, updated_at, services!inner(name, category, domain, logo_url, service_deletion_playbooks(deletion_url, deletion_email, verified_at, email_status))")
      .eq("user_id", user.id)
      .order("id")
      .range(from, to);
  type ServiceRow = NonNullable<Awaited<ReturnType<typeof servicesPage>>["data"]>[number];
  const [services, breaches, deletions, values, gmail, outlook, sweeps, userPlan] = await Promise.all([
    fetchAllRows<ServiceRow>(servicesPage).then((data) => ({ data, error: null }), (error) => ({ data: null, error })),
    // Same breach links and Privacy Score as the Accounts page (lib/breaches, lib/risk-score)
    loadUserBreaches(supabase, user.id).then((data) => ({ data, error: null }), (error) => ({ data: null, error })),
    supabase.from("deletion_requests").select("user_service_id, created_at, status").eq("user_id", user.id),
    supabase
      .from("found_values")
      .select(`${VALUE_TOTAL_COLUMNS}, recovered_at`)
      .eq("user_id", user.id)
      .in("type", [...RECOVERABLE_VALUE_TYPES]),
    supabase.from("gmail_accounts").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    supabase.from("microsoft_accounts").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    supabase.from("sweep_events").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "completed"),
    getUserPlan(supabase, user.id),
  ]);

  if (services.error) {
    console.error("progress: failed to load services", services.error);
    return NextResponse.json({ error: "Failed to load progress" }, { status: 500 });
  }

  const rows = services.data ?? [];
  if (breaches.error) console.error("progress: failed to load breaches", breaches.error);
  const links = breaches.data?.links ?? [];
  const breachedIds = new Set(links.map((b) => b.service_id));
  const breachMap = breachesByService(links);
  const deletionByService = new Map((deletions.data ?? []).map((d) => [d.user_service_id, d.created_at as string]));
  const deletionStatus = new Map((deletions.data ?? []).map((d) => [d.user_service_id, d.status as string | null]));
  const cutoff = unusedCutoff(now);

  // Accounts: closed = has a deletion request
  const accounts = rows.filter((r) => isAccountRow(r, r.services));
  const breachedAccounts = accounts.filter((r) => isBreached(r, breachedIds));
  const unusedAccounts = accounts.filter((r) => !isBreached(r, breachedIds) && isUnused(r, cutoff));
  const closed = (r: { id: string }) => deletionByService.has(r.id);
  const closedThisMonth = (r: { id: string }) => (deletionByService.get(r.id) ?? "") >= monthStart;

  const risky = [...breachedAccounts, ...unusedAccounts];
  const riskyClosedThisMonth = risky.filter(closedThisMonth).length;
  const riskyOpenAtMonthStart = risky.filter((r) => !closed(r) || closedThisMonth(r)).length;

  // Newsletters
  const newsletters = rows.filter((r) => isNewsletterRow(r, r.services));
  const unsubscribed = newsletters.filter((r) => r.status === "unsubscribed");

  // Money: claimable now vs already claimed
  const valueRows = (values.data ?? []).filter((v) => v.risk_level !== "high_risk");
  const claimedRows = valueRows.filter((v) => v.status === "recovered");
  const claimableRows = valueRows.filter(isCounted);
  const claimedSum = sumMoney(claimedRows.filter((v) => (v.recovered_at ?? "") >= monthStart));

  const inboxes = (gmail.count ?? 0) + (outlook.count ?? 0);

  const checklist: ChecklistItem[] = [
    { key: "connect", label: "Connect your inbox", done: inboxes > 0 ? 1 : 0, total: 1, href: "/dashboard/settings" },
    { key: "sweep", label: "Run your first sweep", done: (sweeps.count ?? 0) > 0 ? 1 : 0, total: 1, href: "/dashboard" },
    { key: "breached", label: "Close breached accounts", done: breachedAccounts.filter(closed).length, total: breachedAccounts.length, href: "/dashboard/accounts?status=breached" },
    { key: "unused", label: "Close accounts unused for a year", done: unusedAccounts.filter(closed).length, total: unusedAccounts.length, href: "/dashboard/accounts?status=unused" },
    { key: "value", label: "Claim gift cards and rewards", done: claimedRows.length, total: claimedRows.length + claimableRows.length, href: "/dashboard/value-recovery" },
    { key: "newsletters", label: "Unsubscribe from newsletters", done: unsubscribed.length, total: newsletters.length, href: "/dashboard/newsletters" },
  ];

  // Next-step plan: risky accounts a few at a time (lib/next-steps). Free users plan over their
  // fixed preview, the same accounts the Accounts page shows them.
  const ranked = accounts.map((r) => {
    const input = riskInputOf(r, r.services, breachMap);
    const scored = scoredAccount(input, now);
    return { row: r, id: r.id as string, last_seen_at: r.last_seen_at, risk: scored.risk, scored, closed: closed(r), kept: r.is_whitelisted === true };
  });
  const isFree = !userPlan.hasPaidAccess;
  const visibleIds = isFree ? freePreviewIds(ranked, FREE_ACCOUNT_PREVIEW) : null;
  const steps = nextSteps(ranked, { visibleIds });
  const open = ranked.filter((a) => !a.closed);
  const scoreKnown = !breaches.error;
  const items: PlanItem[] = steps.batch.map((a) => {
    const service = Array.isArray(a.row.services) ? a.row.services[0] : a.row.services;
    const playbooks = service?.service_deletion_playbooks as RoutePlaybook | RoutePlaybook[] | null | undefined;
    const playbook = Array.isArray(playbooks) ? playbooks[0] ?? null : playbooks ?? null;
    return {
      id: a.id,
      name: service?.name ?? "Unknown",
      domain: service?.domain ?? null,
      logoUrl: service?.logo_url ?? null,
      level: a.risk.level,
      reasons: a.risk.reasons.slice(0, 2),
      route: deletionRoute(playbook, service?.domain),
      state: a.closed ? (deletionStatus.get(a.id) === "completed" ? "deleted" : "requested") : a.kept ? "kept" : "open",
      gain: scoreKnown && !a.closed ? scoreGain(open, a.id) : 0,
    };
  });
  const plan: NextStepPlan = {
    isFree,
    step: steps.step,
    steps: steps.steps,
    handled: steps.handled,
    total: steps.total,
    done: steps.done,
    lockedRisky: visibleIds
      ? ranked.filter((a) => !visibleIds.has(a.id) && a.risk.level !== "low" && !a.closed && !a.kept).length
      : 0,
    pointsWonBack: scoreKnown ? pointsWonBack(ranked) : null,
    items,
  };

  const payload: ProgressResponse = {
    // Live, from the accounts still open; none when breaches didn't load (it would be wrong)
    privacyScore: breaches.error || accounts.length === 0
      ? null
      : computePrivacyScore(accounts.filter((r) => !closed(r)).map((r) => scoredAccount(riskInputOf(r, r.services, breachMap)))).score,
    month: {
      accountsClosed: accounts.filter(closedThisMonth).length,
      newslettersUnsubscribed: unsubscribed.filter((r) => (r.updated_at ?? "") >= monthStart).length,
      valueClaimed: hasTotal(claimedSum) ? formatSum(claimedSum) : null,
      riskReducedPercent: riskyOpenAtMonthStart ? Math.round((riskyClosedThisMonth / riskyOpenAtMonthStart) * 100) : 0,
    },
    checklist,
    plan,
  };

  return NextResponse.json(payload);
}

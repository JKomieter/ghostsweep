
import { createClient } from "@/utils/supabase/server";
import { FREE_ACCOUNT_PREVIEW } from "@/lib/plans";
import { getUserPlan } from "@/lib/entitlements";
import { upgradeRequired } from "@/lib/free-preview";
import { freePreviewIds } from "@/lib/next-steps";
import { isAccountRow, unusedCutoff } from "@/lib/account-risk";
import { accountRisk, breachesByService, compareAccountRisk, privacyScore as computePrivacyScore, riskInputOf, scoredAccount } from "@/lib/risk-score";
import { NextRequest, NextResponse } from "next/server";
import { loadUserBreaches } from "@/lib/breaches";
import { countUserServices, fetchAllRows } from "@/lib/user-counts";
import { deletionRoute, type RoutePlaybook } from "@/lib/deletion-route";
import { DELETION_REQUESTS_V2, isFeatureEnabled } from "@/lib/feature-flags";
import { pageOf, parsePaging } from "@/lib/account-paging";

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Buster, Pro and Annual all get full access
  const { hasPaidAccess } = await getUserPlan(supabase, user.id);
  const plan = hasPaidAccess ? "pro" : "free";

  // Filters
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status"); // all, breached, unused, deleted
  const categoryFilter = searchParams.get("category");
  const sort = searchParams.get("sort"); // risk, alphabetical, oldest
  const search = searchParams.get("search")?.toLowerCase();
  const emailFilter = searchParams.get("email");
  const whitelistedFilter = searchParams.get("whitelisted"); // "true", "false", or null
  // Paging (lib/account-paging): without ?page the whole filtered list comes back, as before
  const paging = parsePaging(searchParams);

  // Fetch all user services to perform accurate filtering and counting in memory
  // This avoids issues with PostgREST filtering on joined tables (especially NOT checks with NULLs)
  
  // Paged: PostgREST returns at most 1000 rows, which silently cut big inboxes short
  const servicesPage = (from: number, to: number) =>
    supabase
      .from("user_services")
      .select(`
        id,
        service_id,
        email_count,
        first_seen_at,
        last_seen_at,
        status,
        email,
        email_provider,
        source,
        is_spam,
        is_account,
        is_whitelisted,
        services!inner (
          id,
          name,
          domain,
          category,
          logo_url,
          is_breached,
          service_deletion_playbooks (
            deletion_url,
            deletion_email,
            verified_at,
            email_status
          )
        )
      `)
      .eq("user_id", user.id)
      .order("id")
      .range(from, to);
  type ServiceRow = NonNullable<Awaited<ReturnType<typeof servicesPage>>["data"]>[number];

  const [servicesRes, breachesRes, deletionRequestsRes, deletionRequestsV2] = await Promise.all([
    fetchAllRows<ServiceRow>(servicesPage).then(
      (data) => ({ data, error: null }),
      (error) => ({ data: null, error }),
    ),
    // Shared with every screen: links to the user's own accounts, plus whether the check ran
    loadUserBreaches(supabase, user.id).then(
      (b) => ({ data: b, error: null }),
      (error) => ({ data: null, error }),
    ),
    fetchAllRows<{ user_service_id: string; status: string; created_at: string; completed_at: string | null; flow_version: number | null }>(
      (from, to) =>
        supabase
          .from("deletion_requests")
          .select("user_service_id, status, created_at, completed_at, flow_version")
          .eq("user_id", user.id)
          .order("id")
          .range(from, to),
    ).then(
      (data) => ({ data, error: null }),
      (error) => ({ data: null, error }),
    ),
    isFeatureEnabled(DELETION_REQUESTS_V2, user.id),
  ]);

  if (servicesRes.error) {
    console.error("Error fetching accounts:", servicesRes.error);
    return NextResponse.json({ error: "Failed to fetch accounts" }, { status: 500 });
  }

  if (deletionRequestsRes.error) {
    console.error("Error fetching deletion requests:", deletionRequestsRes.error);
    return NextResponse.json({ error: "Failed to fetch accounts" }, { status: 500 });
  }

  if (breachesRes.error) {
    // Don't fall back to "0 breached": that's what hid the breach bug
    console.error("Error fetching breaches:", breachesRes.error);
  }

  const allServices = servicesRes.data || [];
  const userBreaches = breachesRes.data?.links ?? [];
  const deletionRequests = deletionRequestsRes.data || [];
  const breachedServiceIds = new Set(userBreaches.map(ub => ub.service_id));
  
  // Create a map of user_service_id -> deletion_request info
  const deletionRequestMap = new Map<string, { status: string; created_at: string; completed_at: string | null; flow_version: number | null }>();
  for (const dr of deletionRequests) {
    deletionRequestMap.set(dr.user_service_id, {
      status: dr.status,
      created_at: dr.created_at,
      completed_at: dr.completed_at,
      flow_version: dr.flow_version ?? null,
    });
  }

  // 1. Define "Accounts" universe: Not Spam AND Not Newsletter
  const allAccounts = (allServices || []).filter(us => isAccountRow(us, us.services));

  // 2. Calculate global stats for the "Accounts" universe: the same function the dashboard and
  // Settings use (lib/user-counts.ts), so all three show one number
  const counts = countUserServices(allServices, new Set(deletionRequestMap.keys()));
  const activeAccountsList = allAccounts.filter(us => !deletionRequestMap.has(us.id));
  const totalCount = counts.accounts;

  // Breached (from active accounts)
  const breachedCount = activeAccountsList.filter(us => {
    return breachedServiceIds.has(us.service_id);
  }).length;

  // Unused (> 365 days) and deleted (accounts with a deletion request)
  const oneYearAgoIso = unusedCutoff();
  const unusedCount = counts.unused;
  const deletedCount = counts.withDeletionRequest;


  // 3. Risk per account and the Privacy Score, from the same factors (lib/risk-score): breaches,
  // sensitive data, how long unused, age. Live, so deleting accounts moves the score right away.
  const breachMap = breachesByService(userBreaches);
  const riskById = new Map(allAccounts.map((us) => [us.id, accountRisk(riskInputOf(us, us.services, breachMap))]));
  const score = breachesRes.error || allAccounts.length === 0
    ? null // without breaches the score would be wrong, and without accounts there's nothing to score
    : computePrivacyScore(activeAccountsList.map((us) => scoredAccount(riskInputOf(us, us.services, breachMap))));
  const privacyScore = score?.score ?? null;


  // Free tier: a fixed preview of the riskiest accounts, chosen across ALL accounts (any status,
  // whitelisted or not) so deleting/whitelisting can't pull hidden accounts into view.
  const isFree = plan === "free";
  const byRisk = (a: (typeof allAccounts)[number], b: (typeof allAccounts)[number]) =>
    compareAccountRisk({ id: a.id, risk: riskById.get(a.id)!, last_seen_at: a.last_seen_at }, { id: b.id, risk: riskById.get(b.id)!, last_seen_at: b.last_seen_at });
  // Shared with the dashboard's next-step plan (lib/next-steps), so both show the same accounts
  const previewIds = isFree
    ? freePreviewIds(allAccounts.map((us) => ({ id: us.id, last_seen_at: us.last_seen_at, risk: riskById.get(us.id)! })), FREE_ACCOUNT_PREVIEW)
    : null;

  // What the free preview leaves out, as numbers only: no names, domains or logos of hidden accounts.
  const locked = previewIds ? summarizeHidden() : null;
  function summarizeHidden() {
    const hidden = allAccounts.filter(
      us => !previewIds!.has(us.id) && !deletionRequestMap.has(us.id) && us.is_whitelisted !== true,
    );
    const categories = new Map<string, number>();
    let breached = 0, unused = 0, sendable = 0;
    for (const us of hidden) {
      const service = Array.isArray(us.services) ? us.services[0] : us.services;
      if (breachedServiceIds.has(us.service_id)) breached++;
      if (us.last_seen_at && us.last_seen_at < oneYearAgoIso) unused++;
      if (deletionRoute(firstPlaybook(service?.service_deletion_playbooks), service?.domain) === "send") sendable++;
      const category = service?.category;
      if (category && category !== "Other") categories.set(category, (categories.get(category) ?? 0) + 1);
    }
    return {
      count: hidden.length,
      breached,
      unused,
      sendable,
      topCategories: [...categories.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([category, count]) => ({ category, count })),
    };
  }

  // 4. Apply View Filters (Status & Category)
  let filteredAccounts = previewIds ? allAccounts.filter(us => previewIds.has(us.id)) : allAccounts;

  // Status Filter
  if (status === "breached") {
    filteredAccounts = filteredAccounts.filter(us => {
      return !deletionRequestMap.has(us.id) && breachedServiceIds.has(us.service_id);
    });
  } else if (status === "unused") {
    filteredAccounts = filteredAccounts.filter(us => {
      return !deletionRequestMap.has(us.id) && us.last_seen_at && us.last_seen_at < oneYearAgoIso;
    });
  } else if (status === "deleted") {
    // Show accounts that have a deletion request
    filteredAccounts = filteredAccounts.filter(us => deletionRequestMap.has(us.id));
  } else {
    // Default: Show all ACTIVE accounts (without deletion requests)
    filteredAccounts = filteredAccounts.filter(us => !deletionRequestMap.has(us.id));
  }

  // Category Filter
  if (categoryFilter && categoryFilter !== "all") {
    filteredAccounts = filteredAccounts.filter(us => {
      const service = Array.isArray(us.services) ? us.services[0] : us.services;
      return service?.category === categoryFilter;
    });
  }

  // Email Filter
  if (emailFilter && emailFilter !== "all") {
    filteredAccounts = filteredAccounts.filter(us => us.email === emailFilter);
  }

  // Whitelisted Filter
  // By default, show only unwhitelisted accounts unless explicitly requesting whitelisted
  if (whitelistedFilter === "true") {
    filteredAccounts = filteredAccounts.filter(us => us.is_whitelisted === true);
  } else {
    // Default: show unwhitelisted accounts only
    filteredAccounts = filteredAccounts.filter(us => us.is_whitelisted !== true);
  }

  // Search Filter
  if (search) {
    filteredAccounts = filteredAccounts.filter(us => {
      const service = Array.isArray(us.services) ? us.services[0] : us.services;
      const name = service?.name?.toLowerCase() || "";
      const domain = service?.domain?.toLowerCase() || "";
      return name.includes(search) || domain.includes(search);
    });
  }


  // 5. Apply Sorting
  filteredAccounts.sort((a, b) => {
    const serviceA = Array.isArray(a.services) ? a.services[0] : a.services;
    const serviceB = Array.isArray(b.services) ? b.services[0] : b.services;

    if (sort === "alphabetical") {
      return (serviceA?.name || "").localeCompare(serviceB?.name || "");
    } else if (sort === "oldest") {
      const dateA = a.first_seen_at ? new Date(a.first_seen_at).getTime() : 0;
      const dateB = b.first_seen_at ? new Date(b.first_seen_at).getTime() : 0;
      return dateA - dateB;
    } else {
      // "risk": the risk score (lib/risk-score), not just age
      return byRisk(a, b);
    }
  });


  // 6. One page of the filtered, sorted list (counts above cover everything)
  const filteredCount = filteredAccounts.length;
  const { rows: pageRows, page, pageSize, pageCount } = pageOf(filteredAccounts, paging);

  // 7. Map to Response Format
  const accounts = pageRows.map(us => {
    const service = Array.isArray(us.services) ? us.services[0] : us.services;
    
    // Calculate days since last seen
    let daysSinceLastSeen = null;
    if (us.last_seen_at) {
      const lastSeen = new Date(us.last_seen_at);
      const now = new Date();
      daysSinceLastSeen = Math.floor((now.getTime() - lastSeen.getTime()) / (1000 * 60 * 60 * 24));
    }

    const isBreached = breachedServiceIds.has(us.service_id);
    const deletionRequest = deletionRequestMap.get(us.id);

    return {
      id: us.id,
      service_id: us.service_id,
      name: service?.name,
      domain: service?.domain,
      category: service?.category,
      logo_url: service?.logo_url,
      is_breached: isBreached,
      email_count: us.email_count || 0,
      first_seen_at: us.first_seen_at,
      last_seen_at: us.last_seen_at,
      status: us.status,
      email: us.email,
      is_whitelisted: us.is_whitelisted || false,
      // Added from a password manager export and not (yet) seen in any inbox
      from_password_manager: us.source === "password_manager" && !us.email_provider,
      days_since_last_seen: daysSinceLastSeen,
      risk_level: riskById.get(us.id)!.level,
      risk_score: riskById.get(us.id)!.score,
      // Why it's risky, in plain English, most important first
      risk_reasons: riskById.get(us.id)!.reasons,
      deletion_route: deletionRoute(firstPlaybook(service?.service_deletion_playbooks), service?.domain),
      deletion_request: deletionRequest ? {
        status: deletionRequest.status,
        created_at: deletionRequest.created_at,
        completed_at: deletionRequest.completed_at,
        flow_version: deletionRequest.flow_version,
      } : null,
    };
  });

  // Extract unique emails from the full "Accounts" universe (not just filtered)
  const availableEmails = Array.from(new Set(
    allAccounts
      .map(a => a.email)
      .filter((e): e is string => typeof e === 'string' && e.length > 0)
  ));

  // Free users only ever get rows from their fixed preview set (filtered above). Their name, domain
  // and logo stay visible so the preview shows real, recognizable accounts.
  const processedAccounts = accounts;

  return NextResponse.json({
    plan,
    blurred: isFree,
    previewOnly: isFree, // New flag to indicate limited data
    previewCount: isFree ? FREE_ACCOUNT_PREVIEW : null,
    locked, // free only: what the preview hides, counted
    privacyScore,
    // How the score is made and how to raise it (null when there's no score)
    privacyScoreFactors: score?.factors ?? null,
    totalCount: totalCount || 0,
    breachedCount: breachesRes.error ? null : breachedCount,
    breachCheck: breachesRes.data?.check ?? null,
    unusedCount: unusedCount || 0,
    deletedCount: deletedCount || 0,
    availableEmails: isFree ? [] : availableEmails, // Don't expose emails to free users
    deletionRequestsV2: deletionRequestsV2, // feature flag: "Send deletion requests" for selected accounts
    accounts: processedAccounts, // Limited + blurred for free, full for pro
    // Paging over the filtered list
    filteredCount,
    page,
    pageSize,
    pageCount,
  });
}

export async function PATCH(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { ids, status, is_whitelisted } = body;

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return NextResponse.json({ error: "Invalid request: ids array required" }, { status: 400 });
  }

  // Validate inputs: either status update OR whitelist update (or both?)
  // If status is provided, validate it.
  if (status && !["deleted", "active"].includes(status)) {
    return NextResponse.json({ error: "Invalid status: must be 'deleted' or 'active'" }, { status: 400 });
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updateData: any = { 
      updated_at: new Date().toISOString()
    };

    if (status) updateData.status = status;
    if (typeof is_whitelisted !== "undefined") updateData.is_whitelisted = is_whitelisted;

    const { data, error } = await supabase
      .from("user_services")
      .update(updateData)
      .eq("user_id", user.id)
      .in("id", ids)
      .select();

    if (error) {
      console.error("Error updating accounts:", error);
      return NextResponse.json({ error: "Failed to update accounts" }, { status: 500 });
    }

    // If marking as deleted, create deletion_requests for each account
    if (status === "deleted" && data && data.length > 0) {
      const now = new Date().toISOString();
      const deletionRequests = data.map((userService) => ({
        user_id: user.id,
        user_service_id: userService.id,
        status: "completed" as const,
        updated_at: now,
        completed_at: now,
      }));

      // Use upsert to handle cases where deletion request already exists
      const { error: deletionError } = await supabase
        .from("deletion_requests")
        .upsert(deletionRequests, {
          onConflict: "user_id,user_service_id",
          ignoreDuplicates: false,
        });

      if (deletionError) {
        console.error("Error creating deletion requests:", deletionError);
        // Don't fail the request, the user_service was already updated
      }
    }

    // Restoring (undo or "Restore" in the Deletions tab). The accounts list hides any account
    // that has a deletion request, so the request has to be undone too, not just the status.
    if (status === "active" && data && data.length > 0) {
      const restoreError = await undoDeletionRequests(supabase, user.id, data.map((us) => us.id));
      if (restoreError) {
        console.error("Error restoring deletion requests:", restoreError);
        return NextResponse.json({ error: "Failed to restore accounts" }, { status: 500 });
      }
    }

    return NextResponse.json({
      success: true, 
      updated: data?.length || 0,
      message: `Successfully updated ${data?.length || 0} account(s)`
    });
  } catch (error) {
    console.error("Error in PATCH /api/dashboard/accounts:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * Undo "I've deleted this" for the given user_services.
 * - A request that only exists because the user marked the account (no method, never sent) is removed.
 * - A real email request keeps its history and goes back to where it was before being completed:
 *   "sent" if it was sent, otherwise "drafted".
 */
async function undoDeletionRequests(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  userServiceIds: string[],
) {
  const { data: requests, error } = await supabase
    .from("deletion_requests")
    .select("id, deletion_method, sent_at")
    .eq("user_id", userId)
    .in("user_service_id", userServiceIds);
  if (error) return error;

  const markedOnly = (requests ?? []).filter((r) => !r.deletion_method && !r.sent_at).map((r) => r.id);
  const sent = (requests ?? []).filter((r) => r.sent_at).map((r) => r.id);
  const drafted = (requests ?? []).filter((r) => r.deletion_method && !r.sent_at).map((r) => r.id);
  const now = new Date().toISOString();

  const results = await Promise.all([
    markedOnly.length
      ? supabase.from("deletion_requests").delete().eq("user_id", userId).in("id", markedOnly)
      : null,
    sent.length
      ? supabase.from("deletion_requests")
          .update({ status: "sent", completed_at: null, updated_at: now })
          .eq("user_id", userId).in("id", sent)
      : null,
    drafted.length
      ? supabase.from("deletion_requests")
          .update({ status: "drafted", completed_at: null, updated_at: now })
          .eq("user_id", userId).in("id", drafted)
      : null,
  ]);
  return results.find((r) => r?.error)?.error ?? null;
}

export async function DELETE(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  // Permanently removing rows would shrink the free preview set and reveal hidden accounts
  const { hasPaidAccess } = await getUserPlan(supabase, user.id);
  if (!hasPaidAccess) return upgradeRequired("Upgrade to permanently remove accounts from your list.");

  try {
    // Delete associated deletion requests first
    await supabase
      .from("deletion_requests")
      .delete()
      .eq("user_service_id", id)
      .eq("user_id", user.id);

    // Delete the user service
    const { error } = await supabase
      .from("user_services")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      console.error("Error permanently deleting account:", error);
      return NextResponse.json({ error: "Failed to delete account" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error in DELETE /api/dashboard/accounts:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** The embedded playbook arrives as an object (one per service), but older typings say array. */
function firstPlaybook(p: RoutePlaybook | RoutePlaybook[] | null | undefined): RoutePlaybook | null {
  return Array.isArray(p) ? p[0] ?? null : p ?? null;
}

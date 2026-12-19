import { createClient } from "@/utils/supabase/server";
import { NextRequest, NextResponse } from "next/server";
import { emailTrust } from "@/lib/playbook-trust";
import { deletionRoute } from "@/lib/deletion-route";
import { getUserPlan, loadDeletionAllowance } from "@/lib/entitlements";
import { DELETION_REQUESTS_V2, isFeatureEnabled } from "@/lib/feature-flags";
import { requestSenderProvider } from "@/lib/deletion-requests-v2";
import { accountRisk } from "@/lib/risk-score";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  // Fetch the user service with related service data
  const { data: userService, error: serviceError } = await supabase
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
      is_whitelisted,
      services!inner (
        id,
        name,
        domain,
        category,
        logo_url,
        is_breached
      )
    `)
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (serviceError || !userService) {
    console.error("Error fetching account:", serviceError);
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  // Check if user has breaches for this service
  const [breachesRes, playbookRes, deletionRequestRes, gmailAccountsRes, outlookAccountsRes] = await Promise.all([
    supabase
      .from("user_breaches")
      .select(`
        id,
        email,
        breaches (
          id,
          name,
          breach_date,
          description,
          data_classes,
          raw
        )
      `)
      .eq("user_id", user.id)
      .eq("service_id", userService.service_id),
    supabase
      .from("service_deletion_playbooks")
      .select(`
        id,
        deletion_url,
        deletion_email,
        deletion_method,
        deletion_difficulty,
        steps,
        data_retention_notes,
        data_deletion_info,
        identity_verification_notes,
        subject_suggestion,
        confidence,
        verified_at,
        email_status,
        updated_at
      `)
      .eq("service_id", userService.service_id)
      .maybeSingle(),
    supabase
      .from("deletion_requests")
      .select("id, status, created_at, sent_at, completed_at, follow_up_count, deletion_method, auto_follow_up, next_follow_up_at, receiver_email, sender_email, last_follow_up_at, last_reply_at, last_reply_category, last_reply_message_id, thread_id, gmail_message_id, flow_version, scheduled_send_at, send_error, legal_due_at, follow_up_due_at, no_reply_at, previous_status, last_reply_snippet")
      .eq("user_id", user.id)
      .eq("user_service_id", id)
      .maybeSingle(),
    // Which Gmail addresses GhostSweep can send deletion requests from
    supabase
      .from("gmail_accounts")
      .select("gmail_address")
      .eq("user_id", user.id),
    // ...and Outlook ones (an account imported from a password manager can use either)
    supabase
      .from("microsoft_accounts")
      .select("outlook_address")
      .eq("user_id", user.id),
  ]);

  const userBreaches = breachesRes.data;
  // A failed lookup must not read as "not breached"
  const breachesError = !!breachesRes.error;
  if (breachesRes.error) console.error("Error fetching breaches for account:", breachesRes.error);
  const playbook = playbookRes.data;

  const [plan, { data: subscription }, v2, allowance] = await Promise.all([
    getUserPlan(supabase, user.id),
    supabase.from("user_subscriptions").select("free_send_used_at").eq("user_id", user.id).maybeSingle(),
    isFeatureEnabled(DELETION_REQUESTS_V2, user.id),
    // Only used for the "N requests left" line: a failure just hides it
    loadDeletionAllowance(supabase, user.id).catch((e) => {
      console.error("Couldn't load the deletion allowance:", e);
      return null;
    }),
  ]);
  const freeSendUsedAt = subscription?.free_send_used_at ?? null;

  // Whether this user already said this version of the playbook didn't work
  let reportedByMe = false;
  if (playbook) {
    let reportQuery = supabase
      .from("playbook_reports")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("playbook_id", playbook.id);
    reportQuery = playbook.updated_at
      ? reportQuery.eq("playbook_updated_at", playbook.updated_at)
      : reportQuery.is("playbook_updated_at", null);
    const { count } = await reportQuery;
    reportedByMe = (count ?? 0) > 0;
  }
  const deletionRequest = deletionRequestRes.data;

  const isBreached = (userBreaches?.length ?? 0) > 0;

  // A sweep row knows its mailbox; one imported from a password manager has none, so match its address.
  const address = userService.email?.toLowerCase() ?? null;
  const isGmailAddress = !!address && (gmailAccountsRes.data ?? []).some((a) => a.gmail_address?.toLowerCase() === address);
  const outlookAddresses = new Set((outlookAccountsRes.data ?? []).map((a) => String(a.outlook_address ?? "").toLowerCase()).filter(Boolean));
  const mailboxProvider = userService.email_provider
    ?? (isGmailAddress ? "gmail" : address && outlookAddresses.has(address) ? "outlook" : null);

  // Calculate days since last seen
  let daysSinceLastSeen: number | null = null;
  if (userService.last_seen_at) {
    const lastSeen = new Date(userService.last_seen_at);
    const now = new Date();
    daysSinceLastSeen = Math.floor((now.getTime() - lastSeen.getTime()) / (1000 * 60 * 60 * 24));
  }

  // Get service data
  const service = Array.isArray(userService.services) ? userService.services[0] : userService.services;

  // Format breaches
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const breaches = (userBreaches || []).map((ub: any) => {
    const breach = Array.isArray(ub.breaches) ? ub.breaches[0] : ub.breaches;
    return {
      id: ub.id,
      breach_name: breach?.raw?.title || breach?.name || "Unknown Breach",
      breach_date: breach?.breach_date,
      description: breach?.description,
      data_classes: (breach?.data_classes ?? []) as string[],
      email: ub.email ?? null,
    };
  });

  // The same risk model as the Accounts list (lib/risk-score): breaches, data type, category, last used.
  // Imported accounts used to get a fixed "low" here whatever they were.
  const risk = accountRisk({
    category: service?.category ?? null,
    domain: service?.domain ?? null,
    first_seen_at: userService.first_seen_at ?? null,
    last_seen_at: userService.last_seen_at ?? null,
    breaches: breaches.map((b) => ({ name: b.breach_name, breach_date: b.breach_date ?? null, data_classes: b.data_classes })),
  });

  // Build response
  const account = {
    id: userService.id,
    service_id: userService.service_id,
    name: service?.name || "Unknown",
    domain: service?.domain || "",
    category: service?.category || "Unknown",
    logo_url: service?.logo_url || null,
    is_breached: isBreached,
    breaches_error: breachesError,
    email_count: userService.email_count || 0,
    first_seen_at: userService.first_seen_at,
    last_seen_at: userService.last_seen_at,
    status: userService.status,
    email: userService.email,
    // The mailbox this account's address belongs to (for an imported account, the connected one that matches)
    email_provider: mailboxProvider,
    // Added from a password manager export, not found in a mailbox
    from_password_manager: userService.source === "password_manager" && !userService.email_provider,
    // True when this account's address is a connected Gmail mailbox, so GhostSweep can send from it
    deletion_route: deletionRoute(playbook, service?.domain),
    // Sending requests is a paid feature with one free send: the page says which applies
    has_paid_access: plan.hasPaidAccess,
    free_send_available: !plan.hasPaidAccess && !freeSendUsedAt,
    // Free: N a month; Buster: N per pass; Pro: unlimited, with automatic follow-ups
    deletion_allowance: allowance
      ? {
          kind: allowance.allowance.kind,
          left: allowance.left,
          limit: allowance.allowance.kind === "unlimited" ? null : allowance.allowance.limit,
          auto_follow_up: allowance.plan === "pro" || allowance.plan === "sentinel",
        }
      : null,
    // Deletion requests v2 (feature flag): bulk sends with a safety check, preview and consent
    deletion_requests_v2: v2,
    sender_connected: mailboxProvider === "gmail" && isGmailAddress,
    is_whitelisted: userService.is_whitelisted || false,
    days_since_last_seen: daysSinceLastSeen,
    risk_level: risk.level,
    risk_score: risk.score,
    risk_reasons: risk.reasons,
    breaches,
    playbook: playbook ? {
      id: playbook.id,
      deletion_url: playbook.deletion_url,
      deletion_email: playbook.deletion_email,
      deletion_method: playbook.deletion_method,
      deletion_difficulty: playbook.deletion_difficulty,
      steps: playbook.steps,
      data_retention_notes: playbook.data_retention_notes,
      data_deletion_info: playbook.data_deletion_info,
      identity_verification_notes: playbook.identity_verification_notes,
      subject_suggestion: playbook.subject_suggestion,
      confidence: playbook.confidence,
      verified_at: playbook.verified_at,
      email_status: playbook.email_status,
      email_trust: emailTrust(playbook, service?.domain),
      reported_by_me: reportedByMe,
    } : null,
    deletion_request: deletionRequest ? {
      id: deletionRequest.id,
      status: deletionRequest.status,
      created_at: deletionRequest.created_at,
      sent_at: deletionRequest.sent_at,
      completed_at: deletionRequest.completed_at,
      follow_up_count: deletionRequest.follow_up_count,
      deletion_method: deletionRequest.deletion_method,
      next_follow_up_at: deletionRequest.next_follow_up_at,
      receiver_email: deletionRequest.receiver_email,
      sender_email: deletionRequest.sender_email,
      last_follow_up_at: deletionRequest.last_follow_up_at,
      last_reply_at: deletionRequest.last_reply_at,
      last_reply_category: deletionRequest.last_reply_category,
      last_reply_message_id: deletionRequest.last_reply_message_id,
      thread_id: deletionRequest.thread_id,
      gmail_message_id: deletionRequest.gmail_message_id,
      flow_version: deletionRequest.flow_version,
      // Pro: the follow-up goes out automatically (only while they're still on Pro)
      auto_follow_up: !!deletionRequest.auto_follow_up && (plan.plan === "pro" || plan.plan === "sentinel"),
      // v2 requests go out from the mailbox the account was found in: Gmail or Outlook
      sender_provider: requestSenderProvider(deletionRequest.flow_version, userService.email_provider, deletionRequest.sender_email, outlookAddresses),
      scheduled_send_at: deletionRequest.scheduled_send_at,
      send_error: deletionRequest.send_error,
      legal_due_at: deletionRequest.legal_due_at,
      follow_up_due_at: deletionRequest.follow_up_due_at,
      no_reply_at: deletionRequest.no_reply_at,
      previous_status: deletionRequest.previous_status,
      last_reply_snippet: deletionRequest.last_reply_snippet,
    } : null,
  };

  return NextResponse.json(account);
}


import { createClient } from "@/utils/supabase/server";
import { FREE_SUBSCRIPTION_PREVIEW } from "@/lib/plans";
import { getUserPlan } from "@/lib/entitlements";
import { newestFirst, pickPreviewIds, upgradeRequired } from "@/lib/free-preview";
import { NextRequest, NextResponse } from "next/server";
import { isCountedSubscription, isPossibleSubscription, type ValueUserLabel } from "@/lib/found-values";
import { saveValueLabels, VALUE_LABELS } from "@/lib/value-feedback";

/** "Netflix <info@mailer.netflix.com>" → "mailer.netflix.com" */
function senderDomain(from?: string | null): string | null {
  const match = from?.match(/@([a-z0-9.-]+\.[a-z]{2,})/i);
  return match ? match[1].toLowerCase() : null;
}

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Buster, Pro and Annual all get full access
  const { hasPaidAccess } = await getUserPlan(supabase, user.id);
  const plan = hasPaidAccess ? "pro" : "free";

  // Filters
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status"); // active (detected), canceled, kept, not_subscription
  const frequency = searchParams.get("frequency"); // daily, monthly, annual, etc.
  const sort = searchParams.get("sort"); // cost, recent, unused

  // Map status parameter to database status
  const dbStatus = status === "canceled" ? "canceled" :
                   status === "kept" ? "kept" :
                   "active"; // active and not_subscription both read active rows

  let query = supabase
    .from("found_values")
    .select("*")
    .eq("user_id", user.id)
    .eq("type", "subscription");

  // Apply status filter - if no status param, default to active
  if (!status) {
    query = query.eq("status", "active");
  } else {
    query = query.eq("status", dbStatus);
  }

  // Apply frequency filter
  if (frequency && frequency !== "all") {
    query = query.eq("billing_frequency", frequency);
  }

  // Apply sorting
  if (sort === "cost") {
    query = query.order("amount", { ascending: false });
  } else if (sort === "unused") {
    query = query.order("email_date", { ascending: true, nullsFirst: false });
  } else {
    // Default: the most recently received billing email first (not the scan date)
    query = query.order("email_date", { ascending: false, nullsFirst: false });
  }

  const { data: rawSubscriptions } = await query;
  // Older emails for the same service are merged into the newest one. Active lists show what
  // the rules believe (High) or want checked (Medium); "Not a subscription" shows the rest.
  const subscriptions = (rawSubscriptions || []).filter((sub) => {
    if (sub.merged_into) return false;
    if (status === "not_subscription") return sub.user_label === "not_recoverable" || sub.confidence === "low";
    if (dbStatus === "active") return isCountedSubscription(sub) || isPossibleSubscription(sub);
    return true;
  });

  // The same service is often detected in several emails — count each service once, the same way
  // the money totals below are deduplicated, so "N subscriptions" matches the dollar figures
  const serviceKey = (row: { id: string; service_name?: string | null }) => {
    const name = (row.service_name || "").toString().toLowerCase().trim();
    return name || row.id;
  };
  const countUnique = (rows: Array<{ id: string; service_name?: string | null }> | null) =>
    new Set((rows || []).map(serviceKey)).size;

  // Get counts for different statuses
  const { data: canceledRows } = await supabase
    .from("found_values")
    .select("id, service_name")
    .eq("user_id", user.id)
    .eq("type", "subscription")
    .eq("status", "canceled");

  const { data: keptRows } = await supabase
    .from("found_values")
    .select("id, service_name")
    .eq("user_id", user.id)
    .eq("type", "subscription")
    .eq("status", "kept");

  // Calculate financial metrics
  const getMonthlyAmount = (amount: string, freq: string) => {
    const num = Number(amount) || 0;
    switch (freq) {
      case "daily": return num * 30;
      case "weekly": return num * 4.33;
      case "biweekly": return num * 2.17;
      case "monthly": return num;
      case "quarterly": return num / 3;
      case "annual": return num / 12;
      default: return num;
    }
  };

  // Only calculate totals for active subscriptions
  const { data: activeSubscriptions } = await supabase
    .from("found_values")
    .select("id, type, status, amount, billing_frequency, service_name, confidence, merged_into, user_label")
    .eq("user_id", user.id)
    .eq("type", "subscription")
    .eq("status", "active");
  // Only High-confidence (or user-confirmed) subscriptions with a price count; Medium ones are
  // "possible". Deduplicated by normalized `service_name` (fallback to id), cents to dollars.
  const countedSubs = (activeSubscriptions || []).filter(isCountedSubscription);
  const possibleSubs = (activeSubscriptions || []).filter(isPossibleSubscription);
  const possibleMonthlyTotal = possibleSubs.reduce((sum, sub) => sum + getMonthlyAmount(sub.amount, sub.billing_frequency || "monthly"), 0) / 100;
  const seenActive = new Set<string>();
  const monthlyCents = countedSubs.reduce((sum, sub) => {
    const keyRaw = (sub.service_name || "") .toString();
    const key = keyRaw.trim().length ? keyRaw.toLowerCase().trim() : sub.id;
    if (seenActive.has(key)) return sum;
    seenActive.add(key);
    return sum + getMonthlyAmount(sub.amount, sub.billing_frequency || "monthly");
  }, 0);

  const monthlyTotal = monthlyCents / 100;
  const annualTotal = monthlyTotal * 12;

  // Calculate lifetime savings from canceled subscriptions
  const { data: canceledSubs } = await supabase
    .from("found_values")
    .select("id, amount, billing_frequency, recovered_at, service_name")
    .eq("user_id", user.id)
    .eq("type", "subscription")
    .eq("status", "canceled");
  // Deduplicate canceled subscriptions by normalized `service_name` (fallback to id) and convert from cents to dollars
  const seenCanceled = new Set<string>();
  const lifetimeCents = (canceledSubs || []).reduce((sum, sub) => {
    const keyRaw = (sub.service_name || "").toString();
    const key = keyRaw.trim().length ? keyRaw.toLowerCase().trim() : sub.id;
    if (seenCanceled.has(key)) return sum;
    seenCanceled.add(key);
    const monthlySaving = getMonthlyAmount(sub.amount, sub.billing_frequency || "monthly");
    const monthsSaved = sub.recovered_at ? 
      Math.max(1, Math.floor((Date.now() - new Date(sub.recovered_at).getTime()) / (1000 * 60 * 60 * 24 * 30))) : 
      1;
    return sum + (monthlySaving * monthsSaved);
  }, 0);

  const lifetimeSavings = lifetimeCents / 100;

  // Free tier: limit data returned
  const isFree = plan === "free";
  
  // Free tier: a fixed preview of FREE_SUBSCRIPTION_PREVIEW services, chosen across ALL statuses (active,
  // canceled, kept) so canceling or deleting can't pull hidden subscriptions into view.
  let previewIds: Set<string> | null = null;
  if (isFree) {
    const { data: universe } = await supabase
      .from("found_values")
      .select("id, type, status, amount, service_name, detected_at, confidence, merged_into, user_label")
      .eq("user_id", user.id)
      .eq("type", "subscription");
    // Only real (or possible) subscriptions can be previewed, never ones the rules threw out
    const previewable = (universe || []).filter((row) =>
      !row.merged_into && row.confidence !== "low" && row.user_label !== "not_recoverable" && (row.status !== "active" || (Number(row.amount) || 0) > 0 || row.confidence === "medium"));
    previewIds = pickPreviewIds(previewable, FREE_SUBSCRIPTION_PREVIEW, {
      id: (row) => row.id,
      group: serviceKey,
      compare: (a, b) => newestFirst(a.detected_at, b.detected_at),
    });
  }

  // Deduplicate by service (first occurrence wins). Amounts are stored in cents — convert for every plan.
  const seen = new Set<string>();
  const uniqueSubs = (subscriptions || []).filter((sub) => {
    const key = serviceKey(sub);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const visibleSubs = previewIds ? uniqueSubs.filter((sub) => previewIds.has(sub.id)) : uniqueSubs;

  // Attach each subscription's service domain/logo so the client can show its logo
  const serviceIds = Array.from(new Set(visibleSubs.map((sub) => sub.service_id).filter(Boolean))) as string[];
  const servicesById = new Map<string, { domain: string | null; logo_url: string | null }>();
  if (serviceIds.length > 0) {
    const { data: services } = await supabase
      .from("services")
      .select("id, domain, logo_url")
      .in("id", serviceIds);
    for (const svc of services || []) servicesById.set(svc.id, { domain: svc.domain, logo_url: svc.logo_url });
  }

  const processedSubs = visibleSubs.map((sub) => {
    const service = sub.service_id ? servicesById.get(sub.service_id) : undefined;
    return {
      ...sub,
      confidence: sub.confidence ?? "high", // saved before the rules: treated as before until re-assessed
      counted: isCountedSubscription(sub),
      amount: Number(sub.amount) / 100,
      logo_url: sub.logo_url || service?.logo_url || null,
      domain: service?.domain || senderDomain(sub.email_from),
    };
  });

  return NextResponse.json({
    plan,
    blurred: isFree,
    previewOnly: isFree,
    previewCount: isFree ? FREE_SUBSCRIPTION_PREVIEW : null,
    // Real totals for everyone (computed over all active subscriptions, not just the preview)
    monthlyTotal,
    annualTotal,
    /** Medium subscriptions (and trials) worth checking, per month */
    possibleMonthlyTotal,
    possibleCount: possibleSubs.length,
    totalCount: uniqueSubs.length, // Show count so they know what they're missing
    canceledCount: countUnique(canceledRows),
    keptCount: countUnique(keptRows),
    subscriptions: processedSubs,
    lifetimeSavings,
  });
}

export async function PATCH(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { ids, status, action, label } = body;

  if (!ids || !Array.isArray(ids) || ids.length === 0 || ids.length > 500 || !ids.every((id: unknown) => typeof id === "string")) {
    return NextResponse.json({ error: "Invalid request: ids array required" }, { status: 400 });
  }

  // "Not a subscription" (stored as not_recoverable) / "Correct" / undo, logged to tune the rules
  if (action === "label" || action === "unlabel") {
    if (action === "label" && !VALUE_LABELS.includes(label as ValueUserLabel)) {
      return NextResponse.json({ error: "Invalid label" }, { status: 400 });
    }
    const result = await saveValueLabels(supabase, user.id, ids, action === "label" ? (label as ValueUserLabel) : null, "subscription");
    if (result.error) {
      console.error("Error labeling subscriptions:", result.error);
      return NextResponse.json({ error: "Failed to save" }, { status: 500 });
    }
    return NextResponse.json({ success: true, updated: result.updated });
  }

  if (!["canceled", "kept", "active"].includes(status)) {
    return NextResponse.json({ error: "Invalid status: must be 'canceled', 'kept', or 'active'" }, { status: 400 });
  }

  try {
    // Update the status and set recovered_at timestamp for canceled items
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updateData: Record<string, any> = { status };
    if (status === "canceled") {
      updateData.recovered_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from("found_values")
      .update(updateData)
      .eq("user_id", user.id)
      .eq("type", "subscription")
      .in("id", ids)
      .select();

    if (error) {
      console.error("Error updating subscriptions:", error);
      return NextResponse.json({ error: "Failed to update subscriptions" }, { status: 500 });
    }

    return NextResponse.json({ 
      success: true, 
      updated: data?.length || 0,
      message: `Successfully updated ${data?.length || 0} subscription(s)`
    });
  } catch (error) {
    console.error("Error in PATCH /api/dashboard/subscriptions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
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

  // Permanently removing rows would shrink the free preview set and reveal hidden subscriptions
  const { hasPaidAccess } = await getUserPlan(supabase, user.id);
  if (!hasPaidAccess) return upgradeRequired("Upgrade to permanently remove subscriptions from your list.");

  try {
    const { error } = await supabase
      .from("found_values")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .eq("type", "subscription");

    if (error) {
      console.error("Error permanently deleting subscription:", error);
      return NextResponse.json({ error: "Failed to delete subscription" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error in DELETE /api/dashboard/subscriptions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

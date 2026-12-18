
import { createClient } from "@/utils/supabase/server";
import { FREE_SUBSCRIPTION_PREVIEW } from "@/lib/plans";
import { getUserPlan } from "@/lib/entitlements";
import { newestFirst, pickPreviewIds, upgradeRequired } from "@/lib/free-preview";
import { NextRequest, NextResponse } from "next/server";
import { type ValueUserLabel } from "@/lib/found-values";
import { summarizeSubscriptions, type SubscriptionRow } from "@/lib/subscriptions";
import { saveValueLabels, VALUE_LABELS } from "@/lib/value-feedback";

/** "Netflix <info@mailer.netflix.com>" → "mailer.netflix.com" */
function senderDomain(from?: string | null): string | null {
  const match = from?.match(/@([a-z0-9.-]+\.[a-z]{2,})/i);
  return match ? match[1].toLowerCase() : null;
}

const PAGE = 1000;

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Buster, Pro and Annual all get full access
  const { hasPaidAccess } = await getUserPlan(supabase, user.id);
  const plan = hasPaidAccess ? "pro" : "free";

  const { searchParams } = new URL(req.url);
  const tab = searchParams.get("status") || "active"; // active, canceled, kept, not_subscription
  const frequency = searchParams.get("frequency"); // daily, monthly, annual, etc.
  const sort = searchParams.get("sort"); // cost, recent, unused

  // Every subscription row once (paged: PostgREST returns at most 1000 rows). The list and every total
  // below come from this one read, through lib/subscriptions.ts, so they can't disagree.
  const rows: SubscriptionRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("found_values")
      .select("*")
      .eq("user_id", user.id)
      .eq("type", "subscription")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) {
      console.error("Error fetching subscriptions:", error);
      return NextResponse.json({ error: "Couldn't load subscriptions" }, { status: 500 });
    }
    rows.push(...((data ?? []) as SubscriptionRow[]));
    if (!data || data.length < PAGE) break;
  }

  const summary = summarizeSubscriptions(rows);

  // Free tier: a fixed preview of FREE_SUBSCRIPTION_PREVIEW services, picked from every service that shows
  // in a tab (active, canceled, kept) by its newest billing email. Keyed by service, so moving one between
  // tabs can't reveal another. Expired rows aren't in any tab, so they're never the preview.
  let previewKeys: Set<string> | null = null;
  if (!hasPaidAccess) {
    const shown = [...summary.counted, ...summary.possible, ...summary.canceled, ...summary.kept];
    previewKeys = pickPreviewIds(shown, FREE_SUBSCRIPTION_PREVIEW, {
      id: (g) => g.key,
      group: (g) => g.key,
      compare: (a, b) => newestFirst(a.row.email_date ?? a.row.detected_at ?? null, b.row.email_date ?? b.row.detected_at ?? null),
    });
  }

  const groups =
    tab === "canceled" ? summary.canceled
      : tab === "kept" ? summary.kept
        : tab === "not_subscription" ? summary.notSubscription
          : [...summary.counted, ...summary.possible];

  const filtered = frequency && frequency !== "all" ? groups.filter((g) => g.row.billing_frequency === frequency) : groups;
  const time = (v: unknown) => (typeof v === "string" ? new Date(v).getTime() : 0);
  const ordered = [...filtered].sort((a, b) =>
    sort === "unused" ? time(a.row.email_date) - time(b.row.email_date)
      : sort === "recent" ? time(b.row.email_date) - time(a.row.email_date)
        : b.monthlyCents - a.monthlyCents || time(b.row.email_date) - time(a.row.email_date));

  // Attach each subscription's service domain/logo so the client can show its logo
  const serviceIds = Array.from(new Set(ordered.map((g) => g.row.service_id).filter(Boolean))) as string[];
  const servicesById = new Map<string, { domain: string | null; logo_url: string | null }>();
  if (serviceIds.length > 0) {
    const { data: services } = await supabase.from("services").select("id, domain, logo_url").in("id", serviceIds);
    for (const svc of services || []) servicesById.set(svc.id, { domain: svc.domain, logo_url: svc.logo_url });
  }

  const subscriptions = ordered.map((g) => {
    const sub = g.row;
    const amountCents = Number(sub.amount) || 0;
    const base = {
      id: sub.id,
      status: sub.status,
      billing_frequency: sub.billing_frequency ?? null,
      amount_cents: amountCents,
      monthly_cents: g.monthlyCents,
      annual_cents: g.monthlyCents * 12,
      counted: g.bucket === "counted",
      confidence: sub.confidence ?? "high", // saved before the rules: treated as before until re-assessed
      email_date: sub.email_date ?? null,
    };
    // Outside the free preview: listed (so every total is visible) but without the merchant or email
    if (previewKeys && !previewKeys.has(g.key)) return { ...base, locked: true };
    const service = sub.service_id ? servicesById.get(sub.service_id as string) : undefined;
    return {
      ...sub,
      ...base,
      locked: false,
      // Older billing emails for the same service, merged into this one
      duplicate_ids: g.rowIds.filter((id) => id !== sub.id),
      logo_url: (sub.logo_url as string | null) || service?.logo_url || null,
      domain: service?.domain || senderDomain(sub.email_from),
    };
  });

  // Savings from canceled subscriptions: monthly cost x months since canceled (at least 1)
  const lifetimeSavingsCents = summary.canceled.reduce((sum, g) => {
    const recovered = g.row.recovered_at as string | null | undefined;
    const months = recovered ? Math.max(1, Math.floor((Date.now() - new Date(recovered).getTime()) / (1000 * 60 * 60 * 24 * 30))) : 1;
    return sum + g.monthlyCents * months;
  }, 0);

  return NextResponse.json({
    plan,
    blurred: !hasPaidAccess,
    previewOnly: !hasPaidAccess,
    previewCount: hasPaidAccess ? null : FREE_SUBSCRIPTION_PREVIEW,
    // Totals over the same groups the Active tab lists, in cents
    monthlyCents: summary.monthlyCents,
    annualCents: summary.monthlyCents * 12,
    possibleMonthlyCents: summary.possibleMonthlyCents,
    activeCount: summary.activeCount,
    possibleCount: summary.possibleCount,
    canceledCount: summary.canceled.length,
    keptCount: summary.kept.length,
    notSubscriptionCount: summary.notSubscription.length,
    subscriptions,
    lifetimeSavingsCents,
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

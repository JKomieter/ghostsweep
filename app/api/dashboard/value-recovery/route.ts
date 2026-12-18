import { createClient } from "@/utils/supabase/server";
import { FREE_VALUE_PREVIEW } from "@/lib/plans";
import { getUserPlan } from "@/lib/entitlements";
import { newestFirst, pickPreviewIds } from "@/lib/free-preview";
import { NextRequest, NextResponse } from "next/server";
import { saveValueLabels, VALUE_LABELS } from "@/lib/value-feedback";
import { RECOVERABLE_VALUE_TYPES, claimableCents, isCounted, isDetectedUsed, isPossible, possibleCents, type ValueUserLabel } from "@/lib/found-values";
import { fetchAllRows } from "@/lib/user-counts";

type Row = Record<string, unknown> & {
  id: string;
  type: string;
  amount: unknown;
  status: string | null;
  risk_level: string | null;
  confidence?: string | null;
  expiry_state?: string | null;
  merged_into?: string | null;
  user_label?: string | null;
  email_date: string | null;
  detected_at: string | null;
  expiry_date: string | null;
  code: string | null;
  pin: string | null;
  redemption_url: string | null;
};

const VIEWS = ["open", "recoverable", "possible", "expired", "hidden", "recovered"] as const;
type View = (typeof VIEWS)[number];

const isExpired = (v: Row) => v.status === "expired" || v.expiry_state === "expired";
const isHidden = (v: Row) =>
  v.user_label === "not_recoverable" || v.user_label === "already_used" || isDetectedUsed(v) || (v.confidence === "low" && v.user_label !== "correct");

/** Which list a row belongs in. "open" = what's worth claiming or checking. */
function inView(v: Row, view: View): boolean {
  switch (view) {
    case "recoverable": return isCounted(v);
    case "possible": return isPossible(v);
    case "expired": return isExpired(v) && !isHidden(v);
    case "hidden": return isHidden(v);
    case "recovered": return v.status === "recovered";
    default: return isCounted(v) || isPossible(v);
  }
}

const time = (s: string | null) => (s ? new Date(s).getTime() || 0 : 0);

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Buster, Pro and Annual all get full access
  const { hasPaidAccess } = await getUserPlan(supabase, user.id);
  const plan = hasPaidAccess ? "pro" : "free";

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type"); // gift_card, coupon, rewards, refund, or null for all
  const viewParam = searchParams.get("view") ?? searchParams.get("status"); // status kept for old links
  // Default: the recoverable list, whose amounts add up to the headline total
  const view: View = (VIEWS as readonly string[]).includes(viewParam ?? "") ? (viewParam as View) : "recoverable";
  const sort = searchParams.get("sort"); // value, expiry, recent (received date)

  const allowedTypes: string[] = [...RECOVERABLE_VALUE_TYPES];
  // Every row (paged: PostgREST returns at most 1000), so the total matches the dashboard's
  let all: Row[];
  try {
    all = await fetchAllRows<Row>((from, to) =>
      supabase
        .from("found_values")
        .select("*")
        .eq("user_id", user.id)
        .in("type", allowedTypes)
        .in("status", ["active", "recovered", "expired", "ignored"])
        .order("id")
        .range(from, to) as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>,
    );
  } catch (error) {
    console.error("Error fetching found values:", error);
    return NextResponse.json({ error: "Couldn't load your finds" }, { status: 500 });
  }

  // Duplicates (repeat reminders) are folded into the item they merged into
  const duplicates = new Map<string, number>();
  for (const v of all) if (v.merged_into) duplicates.set(v.merged_into, (duplicates.get(v.merged_into) ?? 0) + 1);
  const items = all.filter((v) => !v.merged_into);

  // Totals over everything, not just the current view or preview
  const centsOf = (v: { amount: unknown }) => Number(v.amount) || 0;
  // Same function as the dashboard card (lib/found-values claimableCents): the headline is exactly
  // the sum of the "recoverable" list. Integer cents; the page formats them.
  const totalCents = claimableCents(items);
  const possibleTotalCents = possibleCents(items);
  const recoveredRows = items.filter((v) => v.status === "recovered");
  const recoveredCents = recoveredRows.reduce((sum, v) => sum + centsOf(v), 0);
  const openCount = items.filter((v) => inView(v, "open")).length;

  let list = items.filter((v) => inView(v, view) && (!type || v.type === type));
  list.sort((a, b) => {
    if (sort === "value") return centsOf(b) - centsOf(a) || time(b.email_date) - time(a.email_date);
    if (sort === "expiry") {
      const ea = time(a.expiry_date), eb = time(b.expiry_date);
      if (!ea !== !eb) return ea ? -1 : 1; // items with an expiry date first
      return ea - eb || time(b.email_date) - time(a.email_date);
    }
    return time(b.email_date) - time(a.email_date); // most recently received first
  });

  // Free tier: a fixed preview of the newest FREE_VALUE_PREVIEW items worth claiming or checking,
  // chosen across ALL types so recovering/ignoring items can't pull hidden ones (or their codes) into view.
  const isFree = plan === "free";
  let freeRevealId: string | null = null;
  if (isFree) {
    const universe = items.filter((v) => inView(v, "open") || v.status === "recovered");
    const previewIds = pickPreviewIds(universe, FREE_VALUE_PREVIEW, {
      id: (v) => v.id,
      compare: (a, b) => newestFirst(a.detected_at, b.detected_at),
    });
    // Free users get the code for their single most valuable safe preview item, so they can redeem
    // something real and see the product works. Chosen regardless of status, so it never moves on.
    freeRevealId = universe
      .filter((v) => previewIds.has(v.id) && v.risk_level !== "high_risk" && (v.code || v.pin || v.redemption_url))
      .sort((x, y) => centsOf(y) - centsOf(x) || x.id.localeCompare(y.id))[0]?.id ?? null;
    list = list.filter((v) => previewIds.has(v.id));
  }

  // Amounts are stored in cents: convert for every plan so free and paid users see the same numbers
  const values = list.map((val) => {
    const locked = isFree && val.id !== freeRevealId;
    return {
      ...val,
      amount: Number(val.amount) / 100,
      amount_cents: centsOf(val),
      // Gift card and voucher balances are never checked against the merchant: say so instead of "High"
      balance_checked: false,
      // Risk fields are safety critical, so always present
      risk_level: val.risk_level || "unknown",
      is_verified: val.is_verified ?? false,
      warning_message: val.warning_message,
      confidence: val.confidence ?? "medium", // not yet assessed: treated as Medium
      counted: isCounted(val),
      detected_used: isDetectedUsed(val),
      duplicate_count: duplicates.get(val.id) ?? 0,
      locked,
      has_secret: Boolean(val.code || val.pin || val.redemption_url),
      // Locked items keep the amount, type and dates (the hook) but not where the money is.
      // Withheld server-side so the details can't be read from the network response.
      ...(locked
        ? {
            code: null, pin: null, redemption_url: null,
            email_body_snippet: null, // can contain the code
            service_id: null, service_name: null, logo_url: null,
            email_id: null, email_subject: null, email_from: null, cancel_url: null,
          }
        : {}),
    };
  });

  return NextResponse.json({
    plan,
    blurred: isFree,
    previewOnly: isFree,
    previewCount: isFree ? FREE_VALUE_PREVIEW : null,
    // Real totals for everyone (over all items, not just the preview): seeing the full amount is
    // what makes the upgrade worth it; paying unlocks the rest of the list and recovery
    totalCents,
    possibleCents: possibleTotalCents,
    recoveredCents,
    totalCount: openCount,
    recoveredCount: recoveredRows.length,
    values,
  });
}

export async function PATCH(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { ids, action, label } = body as { ids?: unknown; action?: string; label?: string };

  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500 || !ids.every((id) => typeof id === "string")) {
    return NextResponse.json({ error: "Invalid request: ids array required" }, { status: 400 });
  }

  if (action === "recover") {
    const { data, error } = await supabase
      .from("found_values")
      .update({ status: "recovered", recovered_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .in("id", ids)
      .select("id");
    if (error) {
      console.error("Error updating values:", error);
      return NextResponse.json({ error: "Failed to update values" }, { status: 500 });
    }
    return NextResponse.json({ success: true, updated: data?.length || 0 });
  }

  // "Not recoverable", "Already used", "Correct", and undo (logged to tune the rules, no email content)
  if (action === "label" || action === "unlabel") {
    if (action === "label" && !VALUE_LABELS.includes(label as ValueUserLabel)) {
      return NextResponse.json({ error: "Invalid label" }, { status: 400 });
    }
    const result = await saveValueLabels(supabase, user.id, ids as string[], action === "label" ? (label as ValueUserLabel) : null);
    if (result.error) {
      console.error("Error labeling values:", result.error);
      return NextResponse.json({ error: "Failed to save" }, { status: 500 });
    }
    return NextResponse.json({ success: true, updated: result.updated });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}

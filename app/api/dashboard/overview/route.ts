import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";
import { RECOVERABLE_VALUE_TYPES, VALUE_TOTAL_COLUMNS, claimable, isCounted, type ValueRow } from "@/lib/found-values";
import type { MoneySum } from "@/lib/money";
import { summarizeSubscriptions, type SubscriptionRow } from "@/lib/subscriptions";
import { fetchAllRows, loadUserServiceCounts } from "@/lib/user-counts";
import { getUserPlan } from "@/lib/entitlements";

export async function GET() {
  const supabase = await createClient();
  
      // 1) Auth
      const {
          data: { user },
          error: userError,
      } = await supabase.auth.getUser();
  
      if (userError || !user) {
          return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

  // Every number here comes from the same shared helpers the detail pages use, so the dashboard,
  // Settings and the Accounts / Subscriptions pages agree. Money is integer cents per currency (lib/money.ts).
  let value: MoneySum, subs: ReturnType<typeof summarizeSubscriptions>, counts: Awaited<ReturnType<typeof loadUserServiceCounts>>;
  try {
    const [valueRows, subRows, serviceCounts] = await Promise.all([
      // Money the user can claim (not subscriptions, which are money going out)
      fetchAllRows<ValueRow>((from, to) =>
        supabase.from("found_values").select(VALUE_TOTAL_COLUMNS).eq("user_id", user.id)
          .in("type", [...RECOVERABLE_VALUE_TYPES]).eq("status", "active").order("id").range(from, to) as unknown as PromiseLike<{ data: ValueRow[] | null; error: unknown }>),
      fetchAllRows<SubscriptionRow>((from, to) =>
        supabase.from("found_values")
          .select("id, type, status, amount, currency, billing_frequency, service_name, confidence, merged_into, user_label, email_date, detected_at")
          .eq("user_id", user.id).eq("type", "subscription").order("id").range(from, to) as unknown as PromiseLike<{ data: SubscriptionRow[] | null; error: unknown }>),
      loadUserServiceCounts(supabase, user.id),
    ]);
    value = claimable(valueRows);
    subs = summarizeSubscriptions(subRows);
    counts = serviceCounts;
  } catch (err) {
    console.error("Error loading dashboard overview:", err);
    return NextResponse.json({ error: "Couldn't load your overview" }, { status: 500 });
  }

  // Recent finds: real money only (no subscriptions, $0 items or likely scams). Only display fields
  // are selected so codes/PINs/links never reach the client; free users don't see the merchant
  // either, matching the locked cards on the value page.
  const { hasPaidAccess } = await getUserPlan(supabase, user.id);
  const { data: recentRows } = await supabase
    .from("found_values")
    .select(`id, service_name, email_date, ${VALUE_TOTAL_COLUMNS}`)
    .eq("user_id", user.id)
    .in("type", [...RECOVERABLE_VALUE_TYPES])
    .gt("amount", 0)
    .order("email_date", { ascending: false, nullsFirst: false })
    .limit(40);
  // Newest by the date the email arrived, and only items in the total above (the value page's
  // "Recoverable" list), so the card never lists money its total leaves out
  const recent = (recentRows || [])
    .filter(r => isCounted(r))
    .slice(0, 5)
    .map(r => ({
      id: r.id,
      type: r.type,
      amount: Number(r.amount) || 0, // cents
      currency: r.currency ?? null,
      service_name: hasPaidAccess ? r.service_name : null,
      email_date: r.email_date,
    }));

  return NextResponse.json({
    /** Claimable gift cards, rewards, refunds and coupons */
    value,
    /** Subscriptions in the monthly total (same as the Subscriptions page header) */
    subscriptionsCount: subs.activeCount,
    subscriptionsMonthly: subs.monthly,
    newsletters: counts.newsletters,
    /** Accounts (same as the Accounts page) */
    accounts: counts.accounts,
    /** How those accounts get deleted, shown before someone pays */
    deletionMix: counts.deletionMix,
    recent,
  });
}

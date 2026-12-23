// app/api/dashboard/newsletters/nuke/route.ts
import { createClient } from "@/utils/supabase/server";
import { isPaidPlan } from "@/lib/plans";
import { resolvePlan } from "@/lib/entitlements";
import { NextResponse } from "next/server";
import { protectedReason, PROTECTED_REASON_LABEL } from "@/lib/protected-senders";
import { pickUnsubscribe } from "@/lib/unsubscribe-link";
import { runOneClickUnsubscribes } from "@/lib/one-click-unsubscribe";

// One-click unsubscribes are sent from here (up to 80, 6s each, 10 at a time)
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    
    // Get authenticated user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check if user is Pro or active Buster
    const { data: subscription } = await supabase
      .from("user_subscriptions")
      .select("current_plan, renews_at, scan_credits_remaining")
      .eq("user_id", user.id)
      .maybeSingle();

    const isPaid = isPaidPlan(resolvePlan(subscription));

    if (!isPaid) {
      return NextResponse.json(
        { error: "Upgrade to Pro to use Nuke the Noise" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { ids } = body;

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json(
        { error: "No user_service IDs provided" },
        { status: 400 }
      );
    }

    // Get the user_services to nuke (verify they belong to the user)
    // Join with services to get the unsubscribe_url
    const { data: userServices, error: fetchError } = await supabase
      .from("user_services")
      .select(`
        id,
        service_id,
        unsubscribe_url,
        unsubscribe_method,
        unsubscribe_one_click,
        services (
          id,
          name,
          domain,
          category,
          unsubscribe_url,
          unsubscribe_method
        )
      `)
      .in("id", ids)
      .eq("user_id", user.id);

    if (fetchError) {
      console.error("Error fetching user_services:", fetchError);
      return NextResponse.json(
        { error: "Failed to fetch newsletters" },
        { status: 500 }
      );
    }

    if (!userServices || userServices.length === 0) {
      return NextResponse.json(
        { error: "No valid newsletters found" },
        { status: 404 }
      );
    }

    // Never unsubscribe from banks, government, healthcare, shipping and other important senders
    // (lib/protected-senders), even if they were selected: skip them and say which
    const serviceOf = (us: (typeof userServices)[number]) =>
      (Array.isArray(us.services) ? us.services[0] : us.services) as { name?: string; domain?: string | null; category?: string | null; unsubscribe_url?: string } | null;
    const skipped = userServices
      .map((us) => ({ us, reason: protectedReason(serviceOf(us)) }))
      .filter((x) => x.reason)
      .map(({ us, reason }) => ({ id: us.id, name: serviceOf(us)?.name ?? null, reason: PROTECTED_REASON_LABEL[reason!] }));
    const skippedIds = new Set(skipped.map((s) => s.id));
    const toUnsubscribe = userServices.filter((us) => !skippedIds.has(us.id));

    if (toUnsubscribe.length === 0) {
      return NextResponse.json({
        success: true,
        unsubscribedCount: 0,
        urlsToOpen: [],
        oneClickUnsubscribed: [],
        skipped,
        message: "Nothing to unsubscribe: every selected sender is an important one we skip",
      });
    }

    // Mark the rest as unsubscribed
    const { error: updateError } = await supabase
      .from("user_services")
      .update({ status: "unsubscribed" })
      .in("id", toUnsubscribe.map((us) => us.id))
      .eq("user_id", user.id);

    if (updateError) {
      console.error("Error updating user_services status:", updateError);
      return NextResponse.json(
        { error: "Failed to update newsletter status" },
        { status: 500 }
      );
    }

    // This user's own link first; the shared one only if nothing in it is personal
    const links = toUnsubscribe
      .map(us => {
        const serviceArray = us.services as { id: string; name: string; unsubscribe_url: string | null }[];
        const service = Array.isArray(serviceArray) ? serviceArray[0] : serviceArray;
        const unsub = pickUnsubscribe(us, service);
        return { id: us.id, name: service?.name, url: unsub.url, oneClick: unsub.oneClick };
      })
      .filter((u): u is typeof u & { url: string } => !!u.url);

    // RFC 8058 one-click senders are unsubscribed right here; the rest (and any that
    // failed) are returned so the frontend can open their pages
    const oneClickDone = await runOneClickUnsubscribes(links.filter(l => l.oneClick));
    const oneClickUnsubscribed = links.filter(l => oneClickDone.has(l.id)).map(({ id, name }) => ({ id, name }));
    const unsubscribeUrls = links.filter(l => !oneClickDone.has(l.id)).map(({ id, name, url }) => ({ id, name, url }));

    return NextResponse.json({
      success: true,
      unsubscribedCount: toUnsubscribe.length,
      urlsToOpen: unsubscribeUrls,
      oneClickUnsubscribed,
      skipped,
      message: `Marked ${toUnsubscribe.length} newsletters as unsubscribed`,
    });

  } catch (error) {
    console.error("Error in nuke endpoint:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

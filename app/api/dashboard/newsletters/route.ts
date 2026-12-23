
import { createClient } from "@/utils/supabase/server";
import { FREE_NEWSLETTER_PREVIEW } from "@/lib/plans";
import { getUserPlan } from "@/lib/entitlements";
import { pickPreviewIds, upgradeRequired } from "@/lib/free-preview";
import { NextRequest, NextResponse } from "next/server";
import { isNewsletterRow } from "@/lib/account-risk";
import { protectedReason, PROTECTED_REASON_LABEL } from "@/lib/protected-senders";
import { pickUnsubscribe } from "@/lib/unsubscribe-link";

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Buster, Pro and Annual all get full access
  const { hasPaidAccess } = await getUserPlan(supabase, user.id);
  const plan = hasPaidAccess ? "pro" : "free";

  // Filters
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const sort = searchParams.get("sort");

  // Build query - fetch all potential newsletters/spam for the user
  // We fetch ALL status types initially to calculate accurate counts for tabs
  let query = supabase
    .from("user_services")
    .select(`
      id,
      service_id,
      status,
      email_count,
      last_seen_at,
      is_spam,
      is_account,
      source,
      unsubscribe_url,
      unsubscribe_method,
      unsubscribe_one_click,
      services!inner (
        id,
        name,
        domain,
        category,
        unsubscribe_url,
        unsubscribe_method
      )
    `)
    .eq("user_id", user.id);

  // Apply sorting
  switch (sort) {
    case "emails":
      query = query.order("email_count", { ascending: false });
      break;
    case "recent":
      query = query.order("last_seen_at", { ascending: false, nullsFirst: false });
      break;
    case "alphabetical":
    case "frequency":
    default:
      query = query.order("name", { ascending: true, referencedTable: "services" });
  }

  const { data: allServices, error: queryError } = await query;

  if (queryError) {
    console.error("Error fetching newsletters:", queryError);
    return NextResponse.json({ error: "Failed to fetch newsletters" }, { status: 500 });
  }

  // Filter in memory for newsletters OR spam
  // This is our "Universe" of relevant items
  // Newsletters and promo senders that aren't accounts (lib/account-risk isNewsletterRow, the same rules the
  // Accounts page and counts use). A one-off sender that is neither isn't listed on either page.
  // Banks, government, schools, email providers, utilities, healthcare and shipping are always
  // accounts (lib/protected-senders), so they're never listed here or offered for unsubscribe.
  const allRelevantServices = (allServices || []).filter(us => isNewsletterRow(us, us.services));
  // Senders flagged as newsletters that we keep off this page, so the page can say so
  const importantSenders = (allServices || [])
    .filter(us => us.is_spam === true && (us.status === null || us.status === "active"))
    .map(us => {
      const service = Array.isArray(us.services) ? us.services[0] : us.services;
      const reason = protectedReason(service);
      return reason ? { name: service?.name ?? null, reason: PROTECTED_REASON_LABEL[reason] } : null;
    })
    .filter((x): x is { name: string | null; reason: string } => x !== null);

  // Calculate counts based on the full relevant set
  const activeCount = allRelevantServices.filter(us => us.status === null || us.status === "active").length;
  const unsubscribedCount = allRelevantServices.filter(us => us.status === "unsubscribed").length;

  // Free tier: a fixed preview of the noisiest senders, chosen across ALL statuses (including
  // unsubscribed/deleted) so unsubscribing or deleting can't pull hidden newsletters into view.
  const isFree = plan === "free";
  const previewIds = isFree
    ? pickPreviewIds(allRelevantServices, FREE_NEWSLETTER_PREVIEW, {
        id: (us) => us.id,
        compare: (a, b) => (b.email_count || 0) - (a.email_count || 0),
      })
    : null;
  const visibleServices = previewIds
    ? allRelevantServices.filter(us => previewIds.has(us.id))
    : allRelevantServices;

  // Now apply the status filter for the response list
  let filteredServices = visibleServices;
  if (status === "unsubscribed") {
    filteredServices = visibleServices.filter(us => us.status === "unsubscribed");
  } else {
    // Active: null or 'active', exclude unsubscribed/deleted
    filteredServices = visibleServices.filter(us => us.status === null || us.status === "active");
  }

  // Full count for the current tab (not just the free preview) so free users see what they're missing
  const totalCount = status === "unsubscribed" ? unsubscribedCount : activeCount;

  // Process newsletter data
  const newsletters = filteredServices.map(us => {
    const service = Array.isArray(us.services) ? us.services[0] : us.services;
    // This user's own link first; the shared one only if nothing in it is personal
    const unsub = pickUnsubscribe(us, service);
    return {
      id: us.id,
      service_id: us.service_id,
      name: service?.name,
      unsubscribe_url: unsub.url,
      unsubscribe_method: unsub.method,
      // RFC 8058: the app can unsubscribe without opening the sender's page
      one_click: unsub.oneClick,
      status: us.status === "unsubscribed" ? "unsubscribed" : "active",
      email_count: us.email_count || 0,
      is_spam: us.is_spam || false,
      category: service?.category,
      last_seen_at: us.last_seen_at
    };
  });

  // Calculate stats based on ACTIVE newsletters only (usually makes more sense for "monthly volume")
  // Or should it be based on filtered view? The UI says "monthly volume", usually implies current active load.
  // The previous implementation calculated it on filtered list. 
  // If I'm on "unsubscribed" tab, "monthly volume" of unsubscribed stuff? Probably 0 effectively if successfully unsubscribed?
  // Let's keep it consistent: calculate for the *active* newsletters to show current burden.
  
  const activeServices = allRelevantServices.filter(us => us.status === null || us.status === "active");
  const frequencyBreakdown = {
    daily: 0,
    weekly: 0,
    monthly: 0,
    unknown: 0
  };

  let totalEmailsPerMonth = 0;

  activeServices.forEach(newsletter => {
    const emailCount = newsletter.email_count || 0;
    const monthlyEstimate = Math.round(emailCount / 3); // 90-day count to monthly
    totalEmailsPerMonth += monthlyEstimate;

    // Calculate frequency based on 90-day volume
    if (emailCount >= 60) {
      // > 20/month -> likely daily or close to it
      frequencyBreakdown.daily++;
    } else if (emailCount >= 10) {
      // > 3/month -> likely weekly
      frequencyBreakdown.weekly++;
    } else if (emailCount > 0) {
      // Has received emails -> monthly
      frequencyBreakdown.monthly++;
    } else {
      frequencyBreakdown.unknown++;
    }
  });

  // Free users only ever get rows from their fixed preview set (filtered above)
  const newslettersToReturn = newsletters;
  
  // For free users, blur the newsletter names in the preview
  const processedNewsletters = newslettersToReturn.map(nl => {
    if (isFree) {
      return {
        ...nl,
        name: nl.name,
        unsubscribe_url: nl.unsubscribe_url, // Don't expose unsubscribe URLs to free users
      };
    }
    return nl;
  });

  return NextResponse.json({
    plan,
    blurred: isFree,
    previewOnly: isFree, // New flag to indicate limited data
    previewCount: isFree ? FREE_NEWSLETTER_PREVIEW : null,
    totalCount, // Count of returned items (filtered)
    activeCount, // Count of all active items
    unsubscribedCount, // Count of all unsubscribed items
    // Important senders (banks, government, healthcare...) kept off this page: they're on Accounts
    importantHiddenCount: importantSenders.length,
    importantHidden: hasPaidAccess ? importantSenders.slice(0, 50) : [],
    emailsPerMonth: totalEmailsPerMonth,
    frequencyBreakdown,
    newsletters: processedNewsletters, // Limited + blurred for free, full for pro
  });
}

export async function PATCH(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { ids, status } = body;

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return NextResponse.json({ error: "Invalid request: ids array required" }, { status: 400 });
  }

  if (!["unsubscribed", "active", "deleted"].includes(status)) {
    return NextResponse.json({ error: "Invalid status: must be 'unsubscribed', 'active', or 'deleted'" }, { status: 400 });
  }

  try {
    // Never mark an important sender (bank, government, healthcare...) unsubscribed: skip and say which
    let allowedIds: string[] = ids;
    const skipped: { id: string; name: string | null; reason: string }[] = [];
    if (status === "unsubscribed") {
      const { data: rows, error: lookupError } = await supabase
        .from("user_services")
        .select("id, services!inner(name, domain, category)")
        .eq("user_id", user.id)
        .in("id", ids);
      if (lookupError) {
        console.error("Error checking newsletters before unsubscribe:", lookupError);
        return NextResponse.json({ error: "Failed to update newsletters" }, { status: 500 });
      }
      for (const row of rows ?? []) {
        const service = (Array.isArray(row.services) ? row.services[0] : row.services) as { name?: string; domain?: string | null; category?: string | null } | null;
        const reason = protectedReason(service);
        if (reason) skipped.push({ id: row.id, name: service?.name ?? null, reason: PROTECTED_REASON_LABEL[reason] });
      }
      const skippedIds = new Set(skipped.map((s) => s.id));
      allowedIds = ids.filter((id: string) => !skippedIds.has(id));
      if (allowedIds.length === 0) return NextResponse.json({ success: true, updated: 0, skipped });
    }

    // Update the status
    const updateData = { 
      status: status, // Store the explicit status value
      updated_at: new Date().toISOString()
    };

    const { data, error } = await supabase
      .from("user_services")
      .update(updateData)
      .eq("user_id", user.id)
      .in("id", allowedIds)
      .select();

    if (error) {
      console.error("Error updating newsletters:", error);
      return NextResponse.json({ error: "Failed to update newsletters" }, { status: 500 });
    }

    return NextResponse.json({ 
      success: true, 
      updated: data?.length || 0,
      skipped,
      message: `Successfully updated ${data?.length || 0} newsletter(s)`
    });
  } catch (error) {
    console.error("Error in PATCH /api/dashboard/newsletters:", error);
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

  // Permanently removing rows would shrink the free preview set and reveal hidden newsletters
  const { hasPaidAccess } = await getUserPlan(supabase, user.id);
  if (!hasPaidAccess) return upgradeRequired("Upgrade to permanently remove newsletters from your list.");

  try {
    const { error } = await supabase
      .from("user_services")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      console.error("Error permanently deleting newsletter:", error);
      return NextResponse.json({ error: "Failed to delete newsletter" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error in DELETE /api/dashboard/newsletters:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

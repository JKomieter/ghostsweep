import { createClient } from "@/utils/supabase/server";
import { loadPrivacyScore } from "@/lib/privacy-score";
import { isPaidPlan, FREE_SHADOW_PROFILE_PREVIEW } from "@/lib/plans";
import { getUserPlan, resolvePlan } from "@/lib/entitlements";
import { isSensitiveProfile } from "@/lib/sensitive-sites";
import { pickPreviewIds, upgradeRequired } from "@/lib/free-preview";
import { NextRequest, NextResponse } from "next/server";

const VALID_STATUSES = ["active", "ignored", "deleted"] as const;

export async function PATCH(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, status } = await req.json();

    if (!id || !status) {
      return NextResponse.json(
        { error: "id and status are required" },
        { status: 400 }
      );
    }

    if (!VALID_STATUSES.includes(status)) {
      return NextResponse.json(
        { error: `status must be one of: ${VALID_STATUSES.join(", ")}` },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("shadow_profiles")
      .update({ status })
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (error) {
      // Details stay in server logs; never expose database errors to the client
      console.error("shadow-profiles error:", error.message);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }

    return NextResponse.json({ profile: data });
  } catch (error) {
    console.error("Shadow profile PATCH error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }

    // Permanently removing rows would shrink the free preview set and reveal hidden profiles
    const { hasPaidAccess } = await getUserPlan(supabase, user.id);
    if (!hasPaidAccess) return upgradeRequired("Upgrade to permanently remove shadow profiles.");

    const { error } = await supabase
      .from("shadow_profiles")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      // Details stay in server logs; never expose database errors to the client
      console.error("shadow-profiles error:", error.message);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Shadow profile DELETE error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Fetch shadow profiles
    const { data: profiles, error: profilesError } = await supabase
      .from("shadow_profiles")
      .select("*")
      .eq("user_id", user.id)
      .order("risk_level", { ascending: false });

    if (profilesError) {
      // Details stay in server logs; never expose database errors to the client
      console.error("shadow-profiles error:", profilesError.message);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }

    // Fetch breach links for this user's shadow profiles
    const { data: breachLinks, error: breachError } = await supabase
      .from("shadow_profile_breaches")
      .select("shadow_profile_id, breach_id")
      .eq("user_id", user.id);

    if (breachError) {
      // Details stay in server logs; never expose database errors to the client
      console.error("shadow-profiles error:", breachError.message);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }

    // Security score: the live Privacy Score (lib/risk-score), the same number as the Accounts page.
    // The vulnerability score still comes from the daily job.
    const [{ data: storedScore }, liveScore] = await Promise.all([
      supabase
        .from("user_security_scores")
        .select("vulnerability_score, last_calculated_at")
        .eq("user_id", user.id)
        .maybeSingle(),
      loadPrivacyScore(supabase, user.id).catch((err) => {
        console.error("shadow-profiles: privacy score failed:", err);
        return null;
      }),
    ]);
    const securityScore = liveScore
      ? { score: liveScore.score, vulnerability_score: storedScore?.vulnerability_score ?? null, last_calculated_at: new Date().toISOString() }
      : null;

    // Fetch user selectors
    const { data: selectors } = await supabase
      .from("user_selectors")
      .select("*")
      .eq("user_id", user.id)
      .order("id", { ascending: true });

    // Fetch plan
    const { data: plan } = await supabase
      .from("user_subscriptions")
      .select("current_plan, renews_at")
      .eq("user_id", user.id)
      .single();

    // Build breach set for quick lookup
    const breachedProfileIds = new Set(
      (breachLinks ?? []).map((b) => b.shadow_profile_id)
    );

    const allProfiles = (profiles ?? []).map((p) => ({
      ...p,
      has_breach: breachedProfileIds.has(p.id),
      is_sensitive: isSensitiveProfile(p.profile_url),
    }));
    // Adult and dating matches stay out of the list and every count until the user asks for them.
    // They aren't part of the free preview or the upgrade offer.
    const enrichedProfiles = allProfiles.filter((p) => !p.is_sensitive);
    const sensitiveProfiles = allProfiles.filter((p) => p.is_sensitive);
    const showSensitive = new URL(req.url).searchParams.get("sensitive") === "1";

    const criticalCount = enrichedProfiles.filter(
      (p) => p.has_breach || p.risk_level >= 4
    ).length;

    const isPremium =
      isPaidPlan(resolvePlan(plan));
    // Free tier: a fixed preview of the highest-risk profiles (any status), with a stable tie-break
    // so the visible set never shifts between requests
    const previewIds = isPremium
      ? null
      : pickPreviewIds(enrichedProfiles, FREE_SHADOW_PROFILE_PREVIEW, {
          id: (p) => String(p.id),
          compare: (a, b) => (Number(b.risk_level) || 0) - (Number(a.risk_level) || 0),
        });
    const visibleProfiles = previewIds
      ? enrichedProfiles.filter((p) => previewIds.has(String(p.id)))
      : enrichedProfiles;
    const hiddenCount = isPremium
      ? 0
      : Math.max(0, enrichedProfiles.length - FREE_SHADOW_PROFILE_PREVIEW);

    return NextResponse.json({
      profiles: showSensitive ? [...visibleProfiles, ...sensitiveProfiles] : visibleProfiles,
      sensitiveCount: sensitiveProfiles.length,
      totalCount: enrichedProfiles.length,
      hiddenCount,
      criticalCount,
      securityScore: securityScore ?? null,
      selectors: selectors ?? [],
      isPremium,
    });
  } catch (error) {
    console.error("Shadow profiles API error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// app/api/sweep/run/route.ts: queue a scan of one inbox
import { createClient } from "@/utils/supabase/server";
import { NextResponse, NextRequest } from "next/server";
import { LIMIT_MESSAGE, loadScanContext, queueSweeps, requestLocation } from "@/lib/sweep-start";

// POST, not GET: starting a sweep changes state (and uses the user's sweep allowance), so it must
// not be triggerable by a cross-site link. SameSite=Lax cookies aren't sent on cross-site POSTs,
// and the proxy rejects foreign Origin headers.
//
// Scans queue: another inbox scanning doesn't stop this one being queued. The worker runs a user's
// scans one at a time and retries when Gmail or Outlook is busy, so nobody is told "try again later".
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    const body = await request.json().catch(() => ({}));
    const email: string | null = typeof body.email === "string" ? body.email : null;
    const emailProvider = (typeof body.email_provider === "string" ? body.email_provider : null) as "gmail" | "outlook" | null;

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!email || !emailProvider) {
      return NextResponse.json(
        { error: "Missing required parameters: email and email_provider", code: "MISSING_PARAMETERS" },
        { status: 400 }
      );
    }
    if (!["gmail", "outlook"].includes(emailProvider)) {
      return NextResponse.json(
        { error: "Invalid email_provider. Must be 'gmail' or 'outlook'", code: "INVALID_PROVIDER" },
        { status: 400 }
      );
    }

    const ctx = await loadScanContext(supabase, user.id);

    // The inbox must belong to this user
    const inbox = ctx.connected.find((i) => i.provider === emailProvider && i.email === email);
    if (!inbox) {
      return emailProvider === "gmail"
        ? NextResponse.json({ error: "Gmail account not found or not connected", code: "GMAIL_NOT_FOUND" }, { status: 404 })
        : NextResponse.json({ error: "Outlook account not found or not connected", code: "OUTLOOK_NOT_FOUND" }, { status: 404 });
    }

    // Only this inbox's own scan blocks a new one: it's already queued, scanning or waiting to retry
    const existing = ctx.activeRows.find((r) => r.email_provider === emailProvider && (r.email ?? "").toLowerCase() === email.toLowerCase());
    if (existing) {
      return NextResponse.json(
        {
          error: "Sweep already in progress",
          code: "SWEEP_IN_PROGRESS",
          sweepId: existing.id,
          status: existing.status,
          message: `${email} is already ${existing.status === "pending" ? "queued" : "being scanned"}. It will finish on its own; you can close this page.`,
        },
        { status: 409 }
      );
    }

    if (ctx.allowance < 1) {
      return NextResponse.json(
        {
          error: "Monthly scan limit reached",
          code: "MONTHLY_LIMIT_REACHED",
          limit: 1,
          resetIn: ctx.daysUntilReset,
          message: LIMIT_MESSAGE(ctx.daysUntilReset),
        },
        { status: 429 }
      );
    }

    const [sweep] = await queueSweeps(supabase, user.id, [inbox], {
      location: await requestLocation(request.headers.get("x-forwarded-for")),
    });

    return NextResponse.json(
      {
        message: "Sweep queued successfully",
        sweepId: sweep?.id,
        status: "pending",
        email,
        provider: emailProvider,
        queuedBehind: ctx.activeRows.length,
      },
      { status: 202 }
    );
  } catch (error) {
    console.error("Error starting sweep:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// app/api/sweep/status/latest/route.ts
import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";
import { inboxScanState, isActiveSweep, latestPerInbox, RETRY_NOTE, type SweepRow } from "@/lib/sweep-queue";

// Phase key type for all sweep phases
type PhaseKey =
    | "account_discovery"
    | "metadata_extraction"
    | "service_normalisation"
    | "account_classification"
    | "data_ingestion"
    | "newsletter_extraction"
    | "value_extraction";

// Map worker statuses -> nice labels + steps
const PHASE_META: Record<
    PhaseKey,
    { label: string; step: number; count: number }
> = {
    account_discovery: {
        label: "Discovering your accounts…",
        step: 1,
        count: 7,
    },
    metadata_extraction: {
        label: "Extracting email metadata…",
        step: 2,
        count: 7,
    },
    service_normalisation: {
        label: "Identifying services…",
        step: 3,
        count: 7,
    },
    account_classification: {
        label: "Classifying accounts…",
        step: 4,
        count: 7,
    },
    data_ingestion: {
        label: "Processing your data…",
        step: 5,
        count: 7,
    },
    newsletter_extraction: {
        label: "Finding newsletters…",
        step: 6,
        count: 7,
    },
    value_extraction: {
        label: "Detecting hidden value…",
        step: 7,
        count: 7,
    },
};

export async function GET(request: Request) {
    try {
        const supabase = await createClient();

        // Check for includeRead query param (only Settings page should use this)
        const { searchParams } = new URL(request.url);
        const includeRead = searchParams.get("includeRead") === "true";

        // ✅ Get user from session
        const {
            data: { user },
            error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        // ✅ Fetch latest sweep for this user
        // By default, only fetch unread sweeps. Settings page can pass ?includeRead=true
        let query = supabase
            .from("sweep_events")
            .select(
                `
                id,
                status,
                progress,
                services_found,
                breaches_found,
                error_message,
                started_at,
                completed_at,
                messages_processed,
                is_read,
                attempts,
                next_attempt_at,
                emails_scanned,
                accounts_total,
                accounts_new,
                batch_id,
                email,
                email_provider
      `,
            )
            .eq("user_id", user.id);

        // Only filter by is_read if not including read sweeps
        if (!includeRead) {
            query = query.eq("is_read", false);
        }

        const { data: sweep, error: sweepError } = await query
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

        if (sweepError && sweepError.code !== "PGRST116") {
            console.error("Error fetching latest sweep:", sweepError);
            return NextResponse.json(
                { error: "Failed to fetch latest sweep" },
                { status: 500 },
            );
        }

        // The last scan that finished, whatever came after it (a failed or running scan doesn't erase it).
        // Onboarding and "Last scan" use this, not the newest row or its is_read flag.
        const { data: lastCompleted, error: lastCompletedError } = await supabase
            .from("sweep_events")
            .select("completed_at")
            .eq("user_id", user.id)
            .eq("status", "completed")
            .order("completed_at", { ascending: false, nullsFirst: false })
            .limit(1)
            .maybeSingle();
        if (lastCompletedError) {
            console.error("Error fetching last completed sweep:", lastCompletedError);
            return NextResponse.json({ error: "Failed to fetch latest sweep" }, { status: 500 });
        }
        const lastCompletedAt: string | null = lastCompleted?.completed_at ?? null;
        const hasCompletedScan = !!lastCompleted;

        // Each inbox's newest scan from the last day, for "Queued / Scanning 40% / Done / Failed, retrying"
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const { data: recent, error: recentError } = await supabase
            .from("sweep_events")
            .select("id, email, email_provider, status, progress, attempts, next_attempt_at, emails_scanned, accounts_new, accounts_total, error_message, created_at, completed_at, batch_id")
            .eq("user_id", user.id)
            .gte("created_at", since)
            .order("created_at", { ascending: false })
            .limit(50);
        if (recentError) {
            console.error("Error fetching recent sweeps:", recentError);
            return NextResponse.json({ error: "Failed to fetch latest sweep" }, { status: 500 });
        }
        const inboxes = latestPerInbox((recent ?? []) as SweepRow[]).map((r) => ({
            sweepId: r.id,
            email: r.email,
            provider: r.email_provider,
            ...inboxScanState(r),
            progress: r.progress,
            nextAttemptAt: r.status === "pending" ? r.next_attempt_at ?? null : null,
            emailsScanned: r.emails_scanned ?? null,
            accountsNew: r.accounts_new ?? null,
            errorMessage: r.status === "failed" ? r.error_message ?? null : null,
            batchId: r.batch_id ?? null,
        }));
        const anyActive = inboxes.some((i) => isActiveSweep((recent ?? []).find((r) => r.id === i.sweepId)?.status));

        // If no sweep found, return "no sweep"
        if (!sweep) {
            return NextResponse.json({
                sweepId: null,
                status: null,
                progress: null,
                phase: null,
                phaseLabel: null,
                phaseStep: null,
                phaseCount: null,
                messagesProcessed: null,
                servicesFound: null,
                breachesFound: null,
                startedAt: null,
                completedAt: null,
                message: "No sweep has been started yet.",
                errorMessage: null,
                isRead: null,
                lastCompletedAt,
                hasCompletedScan,
                inboxes,
                anyActive,
            });
        }

        const rawStatus = sweep.status as string;

        // Type guard for PhaseKey
        const isPhaseKey = (status: string): status is PhaseKey => {
            return status in PHASE_META;
        };

        // Map DB status -> high-level status + phase fields
        let status: "pending" | "processing" | "completed" | "failed" | "cancelled" | null = null;
        let phase: string | null = null;
        let phaseLabel: string | null = null;
        let phaseStep: number | null = null;
        let phaseCount: number | null = null;

        if (rawStatus === "pending") {
            status = "pending";
        } else if (rawStatus === "completed" || rawStatus === "failed" || rawStatus === "cancelled") {
            status = rawStatus;
        } else if (isPhaseKey(rawStatus)) {
            // Any of the phase statuses => treat as processing
            status = "processing";
            phase = rawStatus;
            phaseLabel = PHASE_META[rawStatus].label;
            phaseStep = PHASE_META[rawStatus].step;
            phaseCount = PHASE_META[rawStatus].count;
        } else {
            // Fallback: unknown non-terminal status = processing
            status = "processing";
        }

        if (sweep.error_message) {
            console.log("Sweep error message:", sweep.error_message);
        }

        // Mark the finished sweep read, so the dashboard shows its "scan complete" notice once. Only the
        // dashboard's own unread check does this: Settings and other screens pass includeRead and must not
        // swallow the notice (marking it read here is what brought back "Step 3 of 3: Ready to scan").
        if (!includeRead && (status === "completed" || status === "failed" || status === "cancelled") && !sweep.is_read) {
            const { error: updateError } = await supabase
                .from("sweep_events")
                .update({ is_read: true })
                .eq("id", sweep.id);

            if (updateError) {
                console.error(`Failed to update is_read for sweep with ID ${sweep.id}:`, updateError);
            } else {
                console.log(`Successfully updated is_read for sweep with ID ${sweep.id}`);
            }
        }

        // Scans cancelled before the message was cleared still say they will be retried
        const errorMessage = status === "cancelled" ? null : sweep.error_message === "Token has been expired or revoked." ? 
        "Your gmail access token has expired. Please reconnect your Google account to continue the sweep."
        : sweep.error_message ?? null;
        // Waiting to retry after a busy provider or an unread inbox: not failed yet
        const retrying = rawStatus === "pending" && (sweep.attempts ?? 0) > 0;

        return NextResponse.json({
            sweepId: sweep.id as string,
            status,                       // "pending" | "processing" | "completed" | "failed" | "cancelled"
            progress: sweep.progress ?? null,
            phase,
            phaseLabel,
            phaseStep,
            phaseCount,
            messagesProcessed: sweep.messages_processed ?? null,
            servicesFound: sweep.services_found ?? null,
            breachesFound: sweep.breaches_found ?? null,
            startedAt: sweep.started_at ?? null,
            completedAt: sweep.completed_at ?? null,
            message: undefined,
            errorMessage: retrying ? RETRY_NOTE : errorMessage,
            isRead: sweep.is_read ?? false,
            lastCompletedAt,
            hasCompletedScan,
            retrying,
            nextAttemptAt: retrying ? sweep.next_attempt_at ?? null : null,
            // What the scan read, and the dashboard's account count after it (ghostsweep-api user-counts)
            emailsScanned: sweep.emails_scanned ?? null,
            accountsTotal: sweep.accounts_total ?? null,
            accountsNew: sweep.accounts_new ?? null,
            batchId: sweep.batch_id ?? null,
            inboxes,
            anyActive,
        });
    } catch (error) {
        console.error("Error getting latest sweep:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 },
        );
    }
}
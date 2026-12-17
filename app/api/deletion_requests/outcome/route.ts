// Deletion requests v2: the user says how a request ended ("Deleted", "They need me to verify",
// "Refused"), or undoes that. GhostSweep never marks a request deleted on its own.
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { applyOutcome, undoOutcome, type Outcome } from "@/lib/deletion-outcome";

const OUTCOMES: (Outcome | "undo")[] = ["deleted", "needs_verification", "refused", "undo"];

function fail(status: number, error: string) {
    return NextResponse.json({ error }, { status });
}

export async function POST(req: NextRequest) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return fail(401, "Unauthorized");

    let input: { deletion_request_id?: unknown; outcome?: unknown };
    try {
        input = await req.json();
    } catch {
        return fail(400, "Invalid JSON body");
    }
    const id = typeof input.deletion_request_id === "string" ? input.deletion_request_id : "";
    const outcome = input.outcome as Outcome | "undo";
    if (!id) return fail(400, "Missing deletion_request_id");
    if (!OUTCOMES.includes(outcome)) return fail(400, "Invalid outcome");

    const { data: row, error } = await supabase
        .from("deletion_requests")
        .select("id, user_service_id, status, previous_status, completed_at, flow_version")
        .eq("id", id)
        .eq("user_id", user.id)
        .maybeSingle();
    if (error) {
        console.error("Failed to load deletion request:", error);
        return fail(500, "Couldn't load the request");
    }
    if (!row) return fail(404, "Request not found");
    if (row.flow_version !== 2) return fail(400, "Use \"I've deleted this\" for this request.");

    const now = new Date();
    const change = outcome === "undo" ? undoOutcome(row, now) : applyOutcome(row, outcome, now);
    if ("error" in change) return fail(400, change.error);

    // Only if nothing changed it meanwhile (a reply check, or the same click twice)
    const { data: updated, error: updateError } = await supabase
        .from("deletion_requests")
        .update(change.update)
        .eq("id", row.id)
        .eq("user_id", user.id)
        .eq("status", row.status)
        .select("id, status, previous_status, completed_at")
        .maybeSingle();
    if (updateError) {
        console.error("Failed to set deletion request outcome:", updateError);
        return fail(500, "Couldn't update the request");
    }
    if (!updated) return fail(409, "This request just changed. Refresh and try again.");

    if (change.accountStatus) {
        const { error: accountError } = await supabase
            .from("user_services")
            .update({ status: change.accountStatus, updated_at: now.toISOString() })
            .eq("id", row.user_service_id)
            .eq("user_id", user.id);
        if (accountError) console.error("Couldn't update the account's status:", accountError);
    }

    return NextResponse.json({ deletionRequest: updated });
}

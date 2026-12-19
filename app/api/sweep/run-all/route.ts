// app/api/sweep/run-all/route.ts: "Scan all inboxes"
//
// Queues every connected inbox that isn't already queued or scanning, under one batch_id. The worker
// runs them one at a time; none emails on its own, and the last one to finish sends one summary email
// (ghostsweep-api src/utils/sweep-batch.ts).
import { randomUUID } from "node:crypto";
import { createClient } from "@/utils/supabase/server";
import { NextResponse, NextRequest } from "next/server";
import { inboxesToQueue } from "@/lib/sweep-queue";
import { LIMIT_MESSAGE, loadScanContext, queueSweeps, requestLocation } from "@/lib/sweep-start";

export async function POST(request: NextRequest) {
    try {
        const supabase = await createClient();
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

        const ctx = await loadScanContext(supabase, user.id);
        if (ctx.connected.length === 0) {
            return NextResponse.json({ error: "No inbox connected", code: "NO_INBOXES" }, { status: 400 });
        }

        const toQueue = inboxesToQueue(ctx.connected, ctx.activeRows);
        if (toQueue.length === 0) {
            return NextResponse.json(
                { error: "Every inbox is already queued or scanning", code: "SWEEP_IN_PROGRESS", message: "Every inbox is already queued or being scanned. They'll finish on their own." },
                { status: 409 },
            );
        }

        // The plan's limits apply to each inbox, as when scanning them one by one
        if (ctx.allowance < toQueue.length) {
            const free = ctx.plan === "free" || ctx.allowance === 0;
            return NextResponse.json(
                {
                    error: "Not enough scans left for every inbox",
                    code: ctx.allowance === 0 ? "MONTHLY_LIMIT_REACHED" : "NOT_ENOUGH_SCANS",
                    needed: toQueue.length,
                    allowed: ctx.allowance,
                    resetIn: ctx.daysUntilReset,
                    message: ctx.allowance === 0
                        ? LIMIT_MESSAGE(ctx.daysUntilReset)
                        : free
                            ? `Scanning all ${toQueue.length} inboxes needs ${toQueue.length} scans and your plan has ${ctx.allowance} left. Scan one inbox, or upgrade to Pro for unlimited scans.`
                            : `Scanning all ${toQueue.length} inboxes needs ${toQueue.length} scan credits and you have ${ctx.allowance} left. Scan one inbox, or upgrade to Pro for unlimited scans.`,
                },
                { status: 429 },
            );
        }

        const batchId = randomUUID();
        const queued = await queueSweeps(supabase, user.id, toQueue, {
            location: await requestLocation(request.headers.get("x-forwarded-for")),
            batchId,
        });

        return NextResponse.json(
            {
                message: `Queued ${queued.length} inbox${queued.length === 1 ? "" : "es"}`,
                batchId,
                sweeps: queued,
                skipped: ctx.connected.length - toQueue.length,
            },
            { status: 202 },
        );
    } catch (error) {
        console.error("Error starting scan-all:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}

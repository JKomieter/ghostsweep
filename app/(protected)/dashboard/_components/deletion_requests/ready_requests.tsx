"use client";

// The first deletion requests, picked and ready to approve together. After paying (`bought`) it waits for
// the plan to switch on; on the dashboard it shows to paid users until they've made their first request.
// Nothing is sent from here: the button opens the send dialog, which shows every email and asks for consent.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { Panel } from "@/components/app/surface";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import ServiceLogo from "@/components/service-logo";
import type { ReadyResponse } from "@/lib/ready-requests";
import { isPaidPlan, planIsActive, type PaidPlanId, type PlanResponse } from "@/lib/plans";
import { PROGRESS_QUERY_KEY } from "../next_step_plan";
import SendRequestsDialog from "./send_requests_dialog";

const CHECK_EVERY_MS = 3_000;
const STOP_WAITING_MS = 90_000;

async function getJson<T>(url: string): Promise<T> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load ${url}`);
    return res.json();
}

export default function ReadyRequests({ bought }: { bought?: PaidPlanId }) {
    const queryClient = useQueryClient();
    const [open, setOpen] = useState(false);
    const [sent, setSent] = useState(false);
    const [slow, setSlow] = useState(false);

    const { data: plan } = useQuery<PlanResponse>({
        queryKey: ["plan"],
        queryFn: () => getJson("/api/plan"),
        // The plan from before paying may still be cached
        ...(bought ? { staleTime: 0 } : {}),
        refetchInterval: (q) => (bought && !slow && !(q.state.data && planIsActive(bought, q.state.data.current_plan)) ? CHECK_EVERY_MS : false),
    });
    const active = !!plan && (bought ? planIsActive(bought, plan.current_plan) : isPaidPlan(plan.current_plan));

    useEffect(() => {
        if (!bought || active) return;
        const timer = setTimeout(() => setSlow(true), STOP_WAITING_MS);
        return () => clearTimeout(timer);
    }, [bought, active]);

    const { data, isError } = useQuery<ReadyResponse>({
        queryKey: ["ready-requests", bought ? "bought" : "first"],
        queryFn: () => getJson(`/api/deletion_requests/ready${bought ? "" : "?first=1"}`),
        enabled: active,
        staleTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: 1,
    });

    // The page has its own links when this can't help
    if (isError || (slow && !active)) return null;
    if (!active || !data) {
        return bought ? (
            <Panel>
                <p className="flex items-center gap-2 text-sm text-foreground/60" role="status">
                    <Spinner className="h-4 w-4" /> {active ? "Finding accounts you can delete…" : "Switching on your plan…"}
                </p>
            </Panel>
        ) : null;
    }

    if (sent) {
        return (
            <Panel tone="success">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="flex items-start gap-2 text-sm text-foreground/75">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                        Your deletion requests are on their way. We&apos;ll track the replies for you.
                    </p>
                    <Button asChild size="sm" variant="outline" className="shrink-0">
                        <Link href="/dashboard/accounts?tab=deletions">See requests</Link>
                    </Button>
                </div>
            </Panel>
        );
    }

    if (data.ready.length === 0) {
        if (!bought || data.hasAccounts) return null;
        return (
            <Panel title="Start with a scan">
                <p className="text-sm text-foreground/70">
                    We haven&apos;t found any accounts yet. Run a scan from your dashboard, and we&apos;ll pick the first ones to delete.
                </p>
            </Panel>
        );
    }

    const n = data.ready.length;
    return (
        <>
            <Panel
                tone="success"
                flush
                title={n === 1 ? "1 account is ready to delete" : `${n} accounts are ready to delete`}
                description={`${n === 1 ? "It hasn't" : "They haven't"} emailed you in over a year, and we found no balance or subscription to lose.`}
            >
                <ul className="divide-y divide-border">
                    {data.ready.map((a) => (
                        <li key={a.id} className="flex items-center gap-3 px-5 py-3 sm:px-6">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded bg-foreground/5">
                                <ServiceLogo src={a.logo_url} domain={a.domain ?? ""} name={a.name} fallbackClassName="text-[10px] font-bold text-foreground/60" />
                            </span>
                            <span className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
                                <span className="block truncate text-sm font-medium text-foreground">{a.name}</span>
                                <span className="block truncate text-xs text-foreground/60">{a.reason}</span>
                            </span>
                        </li>
                    ))}
                </ul>
                <div className="flex flex-col gap-3 border-t border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <p className="text-sm text-foreground/60">
                        You&apos;ll see every email and can take any account off the list. Nothing is sent until you approve.
                    </p>
                    <Button className="shrink-0" onClick={() => setOpen(true)}>
                        Review {n === 1 ? "request" : `${n} requests`}
                    </Button>
                </div>
            </Panel>
            <SendRequestsDialog
                open={open}
                onOpenChange={setOpen}
                userServiceIds={data.ready.map((a) => a.id)}
                onQueued={() => {
                    setSent(true);
                    queryClient.invalidateQueries({ queryKey: PROGRESS_QUERY_KEY });
                }}
            />
        </>
    );
}

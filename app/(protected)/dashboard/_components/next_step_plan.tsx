"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Check, CheckCircle2, ChevronRight, Lock } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import ServiceLogo from "@/components/service-logo";
import type { ChecklistItem, PlanItem, ProgressResponse } from "@/app/api/dashboard/progress/route";
import { planMakesUpgradeOffer } from "@/lib/next-steps";
import { useMarkDeleted } from "./accounts/use_mark_deleted";
import { UpgradeTrigger } from "./upgrade_paywall";
import { Pill } from "@/components/app/surface";

export const PROGRESS_QUERY_KEY = ["dashboard-progress"];

function plural(n: number, one: string, many = `${one}s`) {
    return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

/** "This month you closed 5 accounts and claimed $25, risk down 12%", or null when there's no win yet */
function winMessage(m: ProgressResponse["month"]) {
    const parts: string[] = [];
    if (m.accountsClosed > 0) parts.push(`closed ${plural(m.accountsClosed, "account")}`);
    if (m.newslettersUnsubscribed > 0) parts.push(`unsubscribed from ${plural(m.newslettersUnsubscribed, "newsletter")}`);
    if (m.valueClaimed > 0) parts.push(`claimed $${Math.round(m.valueClaimed).toLocaleString()}`);
    if (parts.length === 0) return null;
    const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
    const risk = m.riskReducedPercent > 0 ? `, risk down ${m.riskReducedPercent}%` : "";
    return `This month you ${list}${risk}.`;
}

/** The one button that starts deleting this account, worded for how it gets deleted */
const ACTION_LABEL: Record<PlanItem["route"], string> = {
    send: "Send request",
    website: "Delete on their site",
    email_yourself: "Email them",
    steps: "See how",
};

const STATE_LABEL: Record<PlanItem["state"], string> = {
    open: "",
    requested: "In progress",
    deleted: "Deleted",
    kept: "Kept",
};

async function setKept(id: string, kept: boolean) {
    const res = await fetch("/api/dashboard/accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [id], is_whitelisted: kept }),
    });
    if (!res.ok) throw new Error("Couldn't update Keep");
}

export function useProgress() {
    return useQuery<ProgressResponse>({
        queryKey: PROGRESS_QUERY_KEY,
        queryFn: async () => {
            const res = await fetch("/api/dashboard/progress");
            if (!res.ok) throw new Error("Failed to load progress");
            return res.json();
        },
        staleTime: 60_000,
    });
}

export default function NextStepPlan() {
    const queryClient = useQueryClient();
    const { data, status } = useProgress();

    const refresh = () => {
        queryClient.invalidateQueries({ queryKey: PROGRESS_QUERY_KEY });
        queryClient.invalidateQueries({ queryKey: ["accounts"] });
    };
    const { markDeleted } = useMarkDeleted({ extraInvalidate: [PROGRESS_QUERY_KEY] });
    const keep = useMutation({
        mutationFn: ({ item }: { item: PlanItem }) => setKept(item.id, true),
        onSuccess: (_, { item }) => {
            toast.success(`Keeping ${item.name}`, {
                description: "It's off your plan. You can change this on the Accounts page.",
                action: { label: "Undo", onClick: () => setKept(item.id, false).then(refresh, () => toast.error("Couldn't undo")) },
            });
            refresh();
        },
        onError: (e: Error) => toast.error(e.message),
    });

    // Say so when a step is finished: the moment the list gets shorter is the reward
    const plan = data?.plan;
    const lastStep = useRef<{ step: number; done: boolean } | null>(null);
    useEffect(() => {
        if (!plan) return;
        const prev = lastStep.current;
        lastStep.current = { step: plan.step, done: plan.done };
        if (!prev) return;
        if (plan.done && !prev.done) {
            toast.success("Plan finished", { description: `You've handled all ${plural(plan.total, "risky account")}.` });
        } else if (plan.step > prev.step) {
            toast.success(`Step ${prev.step} done`, { description: `${plural(plan.handled, "risky account")} handled so far. Here are the next ${plan.items.length}.` });
        }
    }, [plan]);

    if (status !== "success" || !data || !plan) return null;

    // No inbox yet: the connect step at the top of the page is the only thing to do
    if (data.checklist.some((c) => c.key === "connect" && c.done < c.total)) return null;

    const setup = data.checklist.filter((c) => c.key === "sweep" && c.done < c.total);
    const extras = data.checklist.filter((c) => (c.key === "value" || c.key === "newsletters") && c.total > 0 && c.done < c.total);
    const win = winMessage(data.month);
    const offer = planMakesUpgradeOffer(plan);
    const busy = markDeleted.isPending || keep.isPending;
    // The bar fills with this step, not the whole list: five actions finish it, however long the list is
    const stepHandled = plan.items.filter((i) => i.state !== "open").length;

    const title = setup.length > 0 ? "Let's get started" : plan.done ? "Your plan is done" : "Your next step";
    const summary =
        setup.length > 0
            ? "Run your first scan and we'll build your cleanup plan."
            : plan.total === 0
              ? "We didn't find any risky accounts. We'll keep watching for new ones."
              : plan.done
                ? `You've handled all ${plural(plan.total, "risky account")}. We'll keep watching for new breaches and finds.`
                : `Your ${plural(plan.items.length, "riskiest account")} right now. Delete each one, or keep it if you still use it.`;

    return (
        <section
            className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            aria-labelledby="next-step-title"
        >
            <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-start sm:justify-between sm:p-8">
                <div className="min-w-0 space-y-2">
                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Cleanup plan</p>
                    <h2 id="next-step-title" className="text-2xl font-semibold tracking-tight text-foreground">
                        {title}
                    </h2>
                    <p className="max-w-xl text-foreground/60">{summary}</p>
                </div>

                {data.privacyScore !== null && setup.length === 0 && (
                    <Link href="/dashboard/accounts" className="group shrink-0 space-y-1 sm:text-right">
                        <span className="block text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Privacy Score</span>
                        <span className="block text-4xl font-semibold tracking-tight tabular-nums text-foreground">
                            {data.privacyScore}
                            <span className="text-base font-medium text-foreground/40"> / 100</span>
                        </span>
                        {(plan.pointsWonBack ?? 0) > 0 && (
                            <span className="block text-xs font-medium text-primary">+{plan.pointsWonBack} won back</span>
                        )}
                    </Link>
                )}
            </div>

            {setup.length > 0 ? (
                <div className="border-t border-border">
                    <ChecklistLinks items={setup} />
                </div>
            ) : (
                <>
                    {plan.total > 0 && !plan.done && (
                        <div className="space-y-2 px-6 pb-6 sm:px-8">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm tabular-nums">
                                <span className="font-medium text-foreground">
                                    Step {plan.step}: {stepHandled} of {plan.items.length} done
                                </span>
                                <span className="text-foreground/50">
                                    {plan.handled.toLocaleString()} of {plural(plan.total, "risky account")} handled overall
                                </span>
                            </div>
                            <Progress value={(stepHandled / Math.max(plan.items.length, 1)) * 100} className="h-1 bg-foreground/[0.07]" />
                        </div>
                    )}

                    {win && (
                        <div className="mx-6 mb-6 flex items-center gap-2.5 rounded-lg bg-primary/[0.06] px-4 py-3 text-sm font-medium text-primary sm:mx-8">
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            {win}
                        </div>
                    )}

                    {!plan.done && plan.items.length > 0 && (
                        <ul className="divide-y divide-border border-t border-border">
                            {plan.items.map((item) => (
                                <PlanRow
                                    key={item.id}
                                    item={item}
                                    busy={busy}
                                    onDeleted={() => markDeleted.mutate([item.id])}
                                    onKeep={() => keep.mutate({ item })}
                                />
                            ))}
                        </ul>
                    )}

                    {offer && (
                        <div className="flex flex-col gap-4 border-t border-border bg-muted/30 px-6 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
                            <div className="space-y-0.5">
                                <p className="font-medium text-foreground">
                                    That&apos;s every account in your free preview.
                                </p>
                                <p className="text-sm text-foreground/60">
                                    {plural(plan.lockedRisky, "more risky account is", "more risky accounts are")} on your full list. Upgrade to keep going.
                                </p>
                            </div>
                            <UpgradeTrigger reason="accounts" className="shrink-0">
                                <span className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
                                    <Lock className="h-3.5 w-3.5" />
                                    Unlock the full plan
                                </span>
                            </UpgradeTrigger>
                        </div>
                    )}

                    {extras.length > 0 && (
                        <div className="border-t border-border pt-5">
                            <p className="px-6 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50 sm:px-8">Also worth doing</p>
                            <ChecklistLinks items={extras} remaining />
                        </div>
                    )}
                </>
            )}
        </section>
    );
}

function PlanRow({ item, busy, onDeleted, onKeep }: { item: PlanItem; busy: boolean; onDeleted: () => void; onKeep: () => void }) {
    const open = item.state === "open";
    return (
        <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-6 py-4 sm:flex-nowrap sm:px-8">
            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-border bg-white p-1.5 dark:bg-foreground/90">
                <ServiceLogo
                    src={item.logoUrl}
                    domain={item.domain}
                    name={item.name}
                    initials={2}
                    className="rounded-md"
                    fallbackClassName="text-foreground/60 dark:text-background/70"
                />
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-2">
                    <span className={open ? "truncate font-medium text-foreground" : "truncate text-foreground/45 line-through decoration-foreground/20"}>
                        {item.name}
                    </span>
                    {open && item.gain > 0 && (
                        <Pill tone="success" className="shrink-0 tabular-nums">+{item.gain} pts</Pill>
                    )}
                </div>
                <p className="truncate text-sm text-foreground/55">{item.reasons.join(" · ")}</p>
            </div>

            {open ? (
                <div className="flex w-full shrink-0 items-center gap-1 pl-14 sm:w-auto sm:pl-0">
                    <Link
                        href={`/dashboard/accounts/${item.id}`}
                        className="group inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                    >
                        {ACTION_LABEL[item.route]}
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                    <button
                        type="button"
                        onClick={onDeleted}
                        disabled={busy}
                        className="h-8 rounded-md px-2.5 text-sm text-foreground/60 transition-colors hover:bg-foreground/[0.05] hover:text-foreground disabled:opacity-50"
                    >
                        I deleted it
                    </button>
                    <button
                        type="button"
                        onClick={onKeep}
                        disabled={busy}
                        className="h-8 rounded-md px-2.5 text-sm text-foreground/60 transition-colors hover:bg-foreground/[0.05] hover:text-foreground disabled:opacity-50"
                    >
                        Keep
                    </button>
                </div>
            ) : (
                <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-primary">
                    <Check className="h-4 w-4" />
                    {STATE_LABEL[item.state]}
                </span>
            )}
        </li>
    );
}

function ChecklistLinks({ items, remaining = false }: { items: ChecklistItem[]; remaining?: boolean }) {
    return (
        <ul className="divide-y divide-border">
            {items.map((item) => (
                <li key={item.key}>
                    <Link
                        href={item.href}
                        className="group flex items-center gap-3 px-6 py-4 text-foreground/85 transition-colors hover:bg-muted/30 hover:text-foreground sm:px-8"
                    >
                        <span className="flex-1">{item.label}</span>
                        {remaining && item.total > 1 && (
                            <span className="text-sm tabular-nums text-foreground/45">{(item.total - item.done).toLocaleString()} left</span>
                        )}
                        <ChevronRight className="h-4 w-4 text-foreground/30 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                </li>
            ))}
        </ul>
    );
}

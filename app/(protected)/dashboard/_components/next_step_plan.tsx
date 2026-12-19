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

export default function NextStepPlan() {
    const queryClient = useQueryClient();
    const { data, status } = useQuery<ProgressResponse>({
        queryKey: PROGRESS_QUERY_KEY,
        queryFn: async () => {
            const res = await fetch("/api/dashboard/progress");
            if (!res.ok) throw new Error("Failed to load progress");
            return res.json();
        },
        staleTime: 60_000,
    });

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

    const setup = data.checklist.filter((c) => (c.key === "connect" || c.key === "sweep") && c.done < c.total);
    const extras = data.checklist.filter((c) => (c.key === "value" || c.key === "newsletters") && c.total > 0 && c.done < c.total);
    const win = winMessage(data.month);
    const offer = planMakesUpgradeOffer(plan);
    const busy = markDeleted.isPending || keep.isPending;
    // The bar fills with this step, not the whole list: five actions finish it, however long the list is
    const stepHandled = plan.items.filter((i) => i.state !== "open").length;

    return (
        <section className="rounded-lg border border-foreground/10 bg-card p-6 space-y-5" aria-labelledby="next-step-title">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                    <h2 id="next-step-title" className="text-sm font-medium text-foreground">
                        {setup.length > 0 ? "Let's get started" : plan.done ? "Your plan is done" : "Your next step"}
                    </h2>
                    <p className="text-xs text-foreground/55">
                        {setup.length > 0
                            ? "Two quick steps and we'll build your cleanup plan."
                            : plan.total === 0
                              ? "We didn't find any risky accounts. We'll keep watching for new ones."
                              : plan.done
                                ? `You've handled all ${plural(plan.total, "risky account")}. We'll keep watching for new breaches and finds.`
                                : `Your ${plural(plan.items.length, "riskiest account")} right now. Delete each one, or keep it if you still use it.`}
                    </p>
                </div>

                {data.privacyScore !== null && setup.length === 0 && (
                    <div className="text-right">
                        <div className="text-2xl font-mono font-medium tabular-nums text-foreground">{data.privacyScore}</div>
                        <div className="text-xs text-foreground/55">
                            Privacy score
                            {(plan.pointsWonBack ?? 0) > 0 && (
                                <span className="text-emerald-700 dark:text-emerald-400"> · +{plan.pointsWonBack} won back</span>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {setup.length > 0 ? (
                <ChecklistLinks items={setup} />
            ) : (
                <>
                    {plan.total > 0 && !plan.done && (
                        <div className="space-y-1.5">
                            <div className="flex items-baseline justify-between gap-3 text-xs tabular-nums">
                                <span className="font-medium text-foreground/80">
                                    Step {plan.step}: {stepHandled} of {plan.items.length} done
                                </span>
                                <span className="text-foreground/50">
                                    {plan.handled.toLocaleString()} of {plural(plan.total, "risky account")} handled overall
                                </span>
                            </div>
                            <Progress value={(stepHandled / Math.max(plan.items.length, 1)) * 100} className="h-1.5 bg-foreground/10" />
                        </div>
                    )}

                    {win && (
                        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            {win}
                        </div>
                    )}

                    {!plan.done && plan.items.length > 0 && (
                        <ul className="divide-y divide-foreground/10 rounded-lg border border-foreground/10">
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
                        <div className="flex flex-col gap-3 rounded-lg border border-foreground/10 bg-foreground/[0.02] p-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="space-y-0.5">
                                <div className="text-sm font-medium text-foreground">
                                    That&apos;s every account in your free preview.
                                </div>
                                <div className="text-xs text-foreground/60">
                                    {plural(plan.lockedRisky, "more risky account is", "more risky accounts are")} on your full list. Upgrade to keep going.
                                </div>
                            </div>
                            <UpgradeTrigger reason="accounts" className="shrink-0">
                                <span className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                                    <Lock className="h-3.5 w-3.5" />
                                    Unlock the full plan
                                </span>
                            </UpgradeTrigger>
                        </div>
                    )}

                    {extras.length > 0 && (
                        <div className="space-y-1">
                            <div className="text-xs text-foreground/55">Also worth doing</div>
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
        <li className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap">
            <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-foreground/10 bg-white p-1.5 dark:bg-foreground/90">
                <ServiceLogo
                    src={item.logoUrl}
                    domain={item.domain}
                    name={item.name}
                    initials={2}
                    className="rounded-md"
                    fallbackClassName="text-foreground/60 dark:text-background/70"
                />
            </div>

            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                    <span className={open ? "truncate text-sm font-medium text-foreground" : "truncate text-sm text-foreground/45 line-through decoration-foreground/20"}>
                        {item.name}
                    </span>
                    {open && item.gain > 0 && (
                        <span className="shrink-0 rounded-md bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                            +{item.gain} pts
                        </span>
                    )}
                </div>
                <div className="truncate text-xs text-foreground/55">{item.reasons.join(" · ")}</div>
            </div>

            {open ? (
                <div className="flex w-full shrink-0 items-center gap-1 sm:w-auto">
                    <Link
                        href={`/dashboard/accounts/${item.id}`}
                        className="group inline-flex items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:bg-foreground/90"
                    >
                        {ACTION_LABEL[item.route]}
                        <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                    <button
                        type="button"
                        onClick={onDeleted}
                        disabled={busy}
                        className="rounded-md px-2.5 py-1.5 text-xs text-foreground/60 hover:bg-foreground/[0.05] hover:text-foreground disabled:opacity-50"
                    >
                        I deleted it
                    </button>
                    <button
                        type="button"
                        onClick={onKeep}
                        disabled={busy}
                        className="rounded-md px-2.5 py-1.5 text-xs text-foreground/60 hover:bg-foreground/[0.05] hover:text-foreground disabled:opacity-50"
                    >
                        Keep
                    </button>
                </div>
            ) : (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                    <Check className="h-3.5 w-3.5" />
                    {STATE_LABEL[item.state]}
                </span>
            )}
        </li>
    );
}

function ChecklistLinks({ items, remaining = false }: { items: ChecklistItem[]; remaining?: boolean }) {
    return (
        <ul className="divide-y divide-foreground/10">
            {items.map((item) => (
                <li key={item.key}>
                    <Link href={item.href} className="group flex items-center gap-3 py-2.5 text-sm text-foreground/85 hover:text-foreground">
                        <span className="flex-1">{item.label}</span>
                        {remaining && item.total > 1 && (
                            <span className="text-xs tabular-nums text-foreground/45">{(item.total - item.done).toLocaleString()} left</span>
                        )}
                        <ChevronRight className="h-4 w-4 text-foreground/30 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                </li>
            ))}
        </ul>
    );
}

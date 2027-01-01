"use client";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose, DialogDescription } from "@/components/ui/dialog";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import ServiceLogo from "@/components/service-logo";
import { ExternalLink, AlertTriangle, X, Check, Trash2, Ban, Undo2, Lock, ArrowRight, Receipt, Calendar, ArrowDownUp } from "lucide-react";
import { toast } from "sonner";
import { NO_MONEY, formatMoney, formatSum, hasTotal, sumMoney, type MoneySum } from "@/lib/money";
import { keepWhileSorting, subscriptionsQuery } from "../_components/dashboard_queries";
import { usePaywall, UpgradeRequiredError, throwIfUpgradeRequired } from "../_components/upgrade_paywall";
import { PageShell, PageHeader, Panel, Pill, EmptyState } from "@/components/app/surface";

type Subscription = {
  id: string;
  user_id: string;
  service_name: string;
  /** All money is integer cents from the API (lib/subscriptions.ts) */
  amount_cents: number;
  /** null until a scan reads it */
  currency: string | null;
  monthly_cents: number;
  annual_cents: number;
  billing_frequency: string | null;
  email_from?: string | null;
  /** Older billing emails for the same service: every action applies to them too */
  duplicate_ids?: string[];
  /** Outside the free preview: amount and period only */
  locked?: boolean;
  next_billing_date: string | null;
  email_date: string | null;
  status: "active" | "canceled" | "kept";
  detected_at: string | null;
  logo_url: string | null;
  domain: string | null;
  plan_details: string | null;
  email_subject: string | null;
  cancel_url: string | null;
  cancel_instructions: Array<string> | null;
  // Rules (ghostsweep-api/src/utils/value-rules.ts)
  confidence?: "high" | "medium" | "low" | null;
  match_rule?: string | null;
  user_label?: "not_recoverable" | "already_used" | "correct" | null;
  counted?: boolean;
};

type SubscriptionsQueryResult = {
  plan: string;
  blurred: boolean;
  previewOnly: boolean;
  previewCount: number | null;
  monthly: MoneySum;
  annual: MoneySum;
  possibleMonthly: MoneySum;
  /** Confident subscriptions in the monthly total */
  activeCount: number;
  possibleCount: number;
  canceledCount: number;
  keptCount: number;
  notSubscriptionCount: number;
  subscriptions: Subscription[];
  lifetimeSavings: MoneySum;
};

const TABS = [
  { key: "active", label: "Active" },
  { key: "canceled", label: "Canceled" },
  { key: "kept", label: "Kept" },
  { key: "not_subscription", label: "Not subscriptions" },
];

const SORTS = [
  { key: "cost", label: "Highest cost" },
  { key: "recent", label: "Most recent" },
  { key: "unused", label: "Least used" },
];

const FILTERS = [
  { key: "all", label: "All billing periods" },
  { key: "daily", label: "Daily" },
  { key: "monthly", label: "Monthly" },
  { key: "annual", label: "Yearly" },
];

const EMPTY: Record<string, { title: string; body: string }> = {
  active: { title: "No active subscriptions", body: "We didn't find any recurring charges in your email." },
  canceled: { title: "No canceled subscriptions yet", body: "Subscriptions you mark as canceled show up here." },
  kept: { title: "Nothing kept yet", body: "Subscriptions you choose to keep show up here." },
  not_subscription: { title: "Nothing here", body: "Everything we found looks like a real subscription." },
};

/** Every service row's ids: the newest billing email plus older ones merged into it */
const groupIds = (sub: Subscription) => [sub.id, ...(sub.duplicate_ids ?? [])];

function getDaysSinceLastBill(emailDate: string | null) {
  if (!emailDate) return null;
  const lastBill = new Date(emailDate);
  const now = new Date();
  return Math.floor((now.getTime() - lastBill.getTime()) / (1000 * 60 * 60 * 24));
}

const formatDay = (date: string) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function SubscriptionsPage() {
  const [tab, setTab] = useState("active");
  const [sort, setSort] = useState("cost");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [modalSub, setModalSub] = useState<Subscription | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const queryClient = useQueryClient();

  const { openPaywall } = usePaywall();
  const {
    data,
    isLoading: loading,
    error,
  } = useQuery({
    ...subscriptionsQuery<SubscriptionsQueryResult>(tab, sort, filter),
    placeholderData: keepWhileSorting(["subscriptions", tab, sort, filter], 2),
  });

  // Bulk select
  const toggleSelect = (id: string) => setSelected(sel => sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id]);
  // Locked (free preview) rows can't be acted on
  const selectable = (data?.subscriptions ?? []).filter((s: Subscription) => !s.locked);
  const selectAll = () => setSelected(selectable.map((s: Subscription) => s.id));
  const clearSelected = () => setSelected([]);
  const allSelected = selected.length === selectable.length && selected.length > 0;

  // Update subscription status mutation
  const updateStatusMutation = useMutation({
    mutationFn: async ({ ids, status }: { ids: string[], status: string }) => {
      const res = await fetch('/api/dashboard/subscriptions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, status })
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || 'Failed to update subscriptions');
      }

      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
      setSelected([]);
      setModalSub(null);
    },
    onError: (error: Error) => {
      console.error('Error updating subscriptions:', error);
      alert('Failed to update subscriptions. Please try again.');
    }
  });

  const markAsCanceled = (sub: Subscription) => {
    updateStatusMutation.mutate({ ids: groupIds(sub), status: "canceled" });
  };

  // "Not a subscription" / "Correct", with undo. Saved as feedback to tune the rules (no email content).
  const labelMutation = useMutation({
    mutationFn: async ({ ids, label }: { ids: string[]; label: "not_recoverable" | "correct" | null }) => {
      const id = ids[0];
      const res = await fetch("/api/dashboard/subscriptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(label ? { ids, action: "label", label } : { ids, action: "unlabel" }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't save that");
      return { id, ids, label };
    },
    onSuccess: ({ ids, label }) => {
      queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] });
      if (label === "not_recoverable") {
        toast.success("Removed: not a subscription", {
          description: "It won't count in your spending. Find it under Not subscriptions.",
          action: { label: "Undo", onClick: () => labelMutation.mutate({ ids, label: null }) },
        });
      } else if (label === "correct") {
        toast.success("Thanks, confirmed", { description: "It now counts in your monthly spending." });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const markAsKept = (sub: Subscription) => {
    updateStatusMutation.mutate({ ids: groupIds(sub), status: "kept" });
  };

  const hardDeleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/dashboard/subscriptions?id=${id}`, { method: "DELETE" });
      throwIfUpgradeRequired(res);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to delete");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
      setConfirmDeleteId(null);
    },
    onError: (err: Error) => {
      setConfirmDeleteId(null);
      if (err instanceof UpgradeRequiredError) return openPaywall("generic");
      alert(err.message);
    },
  });

  const bulkCancel = () => {
    if (!selected.length) return;
    if (confirm(`Are you sure you want to open cancellation pages for ${selected.length} subscription(s)?`)) {
      // Open cancel pages in new tabs
      const subscriptions = data?.subscriptions?.filter(s => selected.includes(s.id)) || [];
      subscriptions.forEach(sub => {
        if (sub.cancel_url) {
          window.open(sub.cancel_url, '_blank');
        }
      });
    }
  };

  // UI helpers
  const previewOnly = data?.previewOnly;
  const monthly = data?.monthly ?? NO_MONEY;
  const possibleMonthly = data?.possibleMonthly ?? NO_MONEY;
  const possibleCount = data?.possibleCount ?? 0;
  const annual = data?.annual ?? NO_MONEY;
  const activeCount = data?.activeCount ?? 0;
  const canceledCount = data?.canceledCount ?? 0;
  const keptCount = data?.keptCount ?? 0;
  const notSubscriptionCount = data?.notSubscriptionCount ?? 0;
  const lifetimeSavings = data?.lifetimeSavings ?? NO_MONEY;
  const previewCount = data?.previewCount || 0;

  const selectedSavings = sumMoney(
    (data?.subscriptions ?? []).filter(s => selected.includes(s.id)).map(s => ({ amount: s.annual_cents, currency: s.currency })),
  );

  const getTabCount = (tabKey: string) => {
    switch (tabKey) {
      // The Active tab lists the counted and the possible ones
      case "active": return activeCount + possibleCount;
      case "canceled": return canceledCount;
      case "kept": return keptCount;
      case "not_subscription": return notSubscriptionCount;
      default: return null;
    }
  };

  const subscriptions = data?.subscriptions ?? [];
  const tabLabel = TABS.find(t => t.key === tab)?.label;
  const empty = EMPTY[tab] ?? EMPTY.active;

  return (
    <PageShell>
      <PageHeader
        title="Subscriptions"
        description="Recurring charges we found in your email. Cancel what you don't use, keep what you do."
      />

      {/* Overview */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <div className="space-y-3 border-b border-border p-6 sm:p-8 lg:border-b-0 lg:border-r">
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">Monthly spending</p>
            {loading ? (
              <Skeleton className="h-12 w-44" />
            ) : (
              <p className="text-5xl font-semibold tracking-tight tabular-nums text-foreground">{formatSum(monthly)}</p>
            )}
            {loading ? (
              <Skeleton className="h-4 w-56" />
            ) : (
              <p className="text-sm text-foreground/60">
                {hasTotal(annual) && <><span className="tabular-nums">{formatSum(annual)}</span> a year across{" "}</>}
                <span className="tabular-nums">{activeCount}</span> active subscription{activeCount === 1 ? "" : "s"}
                {hasTotal(monthly) && monthly.unknown > 0 && `, ${monthly.unknown} not in the total: no currency yet`}
              </p>
            )}
            {!loading && possibleCount > 0 && (
              <Pill tone="warning">
                Possible: {possibleCount} more{hasTotal(possibleMonthly) ? `, ${formatSum(possibleMonthly)}/mo` : ""} to check below
              </Pill>
            )}
          </div>

          {/* gap-px over the border colour draws the hairline between cells */}
          <div className="grid grid-cols-2 gap-px bg-border lg:grid-cols-1">
            <div className="flex flex-col justify-between gap-4 bg-card p-5 sm:p-6">
              <span className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">Potential savings</span>
              <span className="space-y-1">
                <span className="block text-2xl font-semibold tracking-tight tabular-nums text-primary">
                  {loading ? <Skeleton className="h-7 w-24" /> : formatSum(annual)}
                </span>
                <span className="block text-xs text-foreground/60">A year, if you cancel them all</span>
              </span>
            </div>
            <div className="flex flex-col justify-between gap-4 bg-card p-5 sm:p-6">
              <span className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">Lifetime saved</span>
              <span className="space-y-1">
                <span className="block text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                  {loading ? <Skeleton className="h-7 w-24" /> : formatSum(lifetimeSavings)}
                </span>
                <span className="block text-xs text-foreground/60">From cancellations</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="h-auto gap-5 rounded-none border-b border-border bg-transparent p-0">
              {TABS.map(t => (
                <TabsTrigger
                  key={t.key}
                  value={t.key}
                  className="-mb-px flex-none rounded-none border-0 border-b-2 border-transparent px-0 pb-2.5 pt-1 text-sm font-medium text-foreground/60 shadow-none hover:text-foreground data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:border-foreground dark:data-[state=active]:bg-transparent"
                >
                  {t.label}
                  {getTabCount(t.key) !== null && <span className="tabular-nums text-foreground/60">{getTabCount(t.key)}</span>}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger className="h-10 w-auto min-w-[160px] bg-card text-sm" aria-label="Sort">
              <ArrowDownUp className="h-4 w-4 text-foreground/60" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORTS.map(s => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="h-10 w-auto min-w-[160px] bg-card text-sm" aria-label="Billing period">
              <Calendar className="h-4 w-4 text-foreground/60" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FILTERS.map(f => <SelectItem key={f.key} value={f.key}>{f.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* List */}
      <Panel flush>
        <header className="flex items-center gap-4 border-b border-border px-4 py-3 sm:px-5">
          {tab === "active" && (
            <Checkbox
              checked={allSelected ? true : selected.length > 0 ? "indeterminate" : false}
              onCheckedChange={() => (allSelected ? clearSelected() : selectAll())}
              aria-label="Select all"
              disabled={selectable.length === 0}
            />
          )}
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <h2 className="truncate text-sm font-semibold text-foreground">{tab === "active" ? "Active subscriptions" : tabLabel}</h2>
            {!loading && <span className="text-sm tabular-nums text-foreground/60">{subscriptions.length}</span>}
          </div>
          {tab === "active" && !loading && <span className="hidden text-xs text-foreground/60 sm:inline">Amounts per month</span>}
        </header>

        {error ? (
          <EmptyState
            icon={<AlertTriangle className="h-5 w-5" />}
            title="We couldn't load your subscriptions"
            body={typeof error === "string" ? error : error?.message}
          />
        ) : loading ? (
          <ul className="divide-y divide-border" aria-label="Loading subscriptions">
            {Array.from({ length: 5 }).map((_, i) => (
              <li key={i} className="flex items-center gap-4 px-4 py-5 sm:px-5">
                <Skeleton className="h-10 w-10 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-64 max-w-full" />
                </div>
                <Skeleton className="h-6 w-16" />
              </li>
            ))}
          </ul>
        ) : subscriptions.length === 0 ? (
          <EmptyState icon={<Receipt className="h-5 w-5" />} title={empty.title} body={empty.body} />
        ) : (
          <ul className="divide-y divide-border">
            {subscriptions.map((sub: Subscription) => {
              const monthlyAmount = sub.monthly_cents;
              const annualAmount = sub.annual_cents;
              const daysSinceLastBill = getDaysSinceLastBill(sub.email_date);
              const isUnused = daysSinceLastBill && daysSinceLastBill > 30;
              const isHighValue = annualAmount > 50000;
              const isSelected = selected.includes(sub.id);

              if (sub.locked) {
                // Counted in the totals above, so it's listed, but the merchant is for paid plans
                return (
                  <li key={sub.id} className="flex items-center gap-4 px-4 py-4 sm:px-5">
                    {tab === "active" && <span className="w-4 shrink-0" aria-hidden />}
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-border bg-background text-foreground/60">
                      <Lock className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-medium text-foreground/70">Hidden subscription</p>
                      <p className="mt-0.5 text-[13px] capitalize text-foreground/60">
                        {sub.billing_frequency ?? "Billing period unknown"}
                        {sub.email_date ? ` · last charge ${formatDay(sub.email_date)}` : ""}
                        {!sub.counted ? " · possible" : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-base font-semibold tabular-nums text-foreground">{formatMoney(monthlyAmount, sub.currency)}</p>
                      <button type="button" onClick={() => openPaywall("generic")} className="text-xs font-medium text-primary hover:underline underline-offset-2">
                        Upgrade to see it
                      </button>
                    </div>
                  </li>
                );
              }

              const meta = [
                { text: sub.plan_details },
                { text: sub.billing_frequency, capitalize: true },
                { text: sub.email_date ? `Last charge email ${formatDay(sub.email_date)}` : null },
                { text: sub.next_billing_date ? `Next bill ${new Date(sub.next_billing_date).toLocaleDateString()}` : null },
              ].filter((m) => m.text);

              return (
                <li key={sub.id} className={`animate-content-in group flex gap-4 px-4 py-5 transition-colors sm:px-5 ${isSelected ? "bg-primary/[0.04]" : "hover:bg-foreground/[0.015]"}`}>
                  {tab === "active" && (
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => toggleSelect(sub.id)}
                      aria-label={`Select ${sub.service_name}`}
                      className="mt-3"
                    />
                  )}

                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-background">
                    <ServiceLogo src={sub.logo_url} domain={sub.domain} name={sub.service_name} initials={2} fallbackClassName="text-sm font-semibold text-foreground/60" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h3 className="truncate text-[15px] font-medium text-foreground">{sub.service_name}</h3>
                          {sub.status === "active" && tab !== "active" && <Pill tone="neutral">Active</Pill>}
                          {sub.status === "canceled" && <Pill tone="success">Canceled</Pill>}
                          {sub.status === "kept" && <Pill tone="info">Kept</Pill>}
                          {sub.status === "active" && sub.user_label !== "not_recoverable" && sub.confidence !== "low" && (
                            <Pill tone={sub.counted ? "success" : "warning"}>
                              {sub.counted ? (sub.user_label === "correct" ? "Confirmed by you" : "High confidence") : sub.amount_cents > 0 ? "Possible: check it" : "Free trial"}
                            </Pill>
                          )}
                        </div>
                        {meta.length > 0 && (
                          <p className="text-[13px] text-foreground/60">
                            {meta.map((m, i) => (
                              <span key={i}>
                                {i > 0 && <span aria-hidden className="mx-1.5">·</span>}
                                <span className={m.capitalize ? "capitalize" : undefined}>{m.text}</span>
                              </span>
                            ))}
                          </p>
                        )}
                        {(sub.email_from || sub.email_subject) && (
                          <p className="truncate text-xs text-foreground/60" title={`${sub.email_from ?? ""} ${sub.email_subject ?? ""}`}>
                            From {sub.email_from ?? "unknown sender"}{sub.email_subject ? `: “${sub.email_subject}”` : ""}
                          </p>
                        )}
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="text-lg font-semibold tracking-tight tabular-nums text-foreground">
                          {formatMoney(monthlyAmount, sub.currency)}
                          <span className="text-sm font-normal text-foreground/60">/mo</span>
                        </p>
                        <p className="text-xs tabular-nums text-foreground/60">{formatMoney(annualAmount, sub.currency)} a year</p>
                      </div>
                    </div>

                    {(isHighValue || isUnused) && (
                      <div className="flex flex-wrap gap-1.5">
                        {isHighValue && <Pill tone="warning" icon={<AlertTriangle className="h-3 w-3" />}>High value: {formatMoney(annualAmount, sub.currency)}/yr</Pill>}
                        {isUnused && <Pill tone="neutral">Possibly unused: last charge {daysSinceLastBill}d ago</Pill>}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
                      {/* Actions */}
                      {tab === "active" && (
                        <>
                          <Button size="sm" className="h-8 gap-1.5" onClick={() => sub.cancel_url && window.open(sub.cancel_url, '_blank')} disabled={!sub.cancel_url}>
                            <ExternalLink className="h-3.5 w-3.5" />
                            Cancel
                          </Button>
                          <Button variant="outline" size="sm" className="h-8 bg-card" onClick={() => setModalSub(sub)}>
                            Steps
                          </Button>
                          <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-foreground/70" onClick={() => markAsCanceled(sub)} disabled={updateStatusMutation.isPending}>
                            <Check className="h-3.5 w-3.5" />
                            {updateStatusMutation.isPending ? "..." : "Mark canceled"}
                          </Button>
                          <Button variant="ghost" size="sm" className="h-8 text-foreground/70" onClick={() => markAsKept(sub)} disabled={updateStatusMutation.isPending}>
                            Keep
                          </Button>
                        </>
                      )}

                      {/* Is this really a subscription? Corrections tune the rules */}
                      {(tab === "active" || tab === "not_subscription") && (
                        <div className={`flex flex-wrap items-center gap-1.5 ${tab === "active" ? "sm:ml-auto" : ""}`}>
                          {sub.user_label ? (
                            <>
                              <span className="text-xs text-foreground/60">{sub.user_label === "correct" ? "Confirmed by you" : "Marked not a subscription"}</span>
                              <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs text-foreground/60" disabled={labelMutation.isPending} onClick={() => labelMutation.mutate({ ids: groupIds(sub), label: null })}>
                                <Undo2 className="h-3 w-3" /> Undo
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs text-foreground/60 hover:text-foreground" disabled={labelMutation.isPending} onClick={() => labelMutation.mutate({ ids: groupIds(sub), label: "not_recoverable" })}>
                                <Ban className="h-3 w-3" /> Not a subscription
                              </Button>
                              {(!sub.counted || tab === "not_subscription") && (
                                <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs text-foreground/60 hover:text-foreground" disabled={labelMutation.isPending} onClick={() => labelMutation.mutate({ ids: groupIds(sub), label: "correct" })}>
                                  <Check className="h-3 w-3" /> Correct
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {tab === "active" && (
                        confirmDeleteId === sub.id ? (
                          <Button
                            size="sm"
                            className="h-8 gap-1 border border-red-500/40 bg-red-500/10 px-2 text-xs text-red-700 hover:bg-red-500/20 dark:text-red-400"
                            onClick={() => hardDeleteMutation.mutate(sub.id)}
                            disabled={hardDeleteMutation.isPending}
                          >
                            <AlertTriangle className="h-3 w-3" />
                            Confirm delete
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-foreground/60 hover:bg-red-500/5 hover:text-red-600 dark:hover:text-red-400"
                            onClick={() => setConfirmDeleteId(sub.id)}
                            title="Permanently remove this subscription"
                            aria-label="Permanently remove this subscription"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {/* Free plan: the full list is on paid plans */}
      {previewOnly && subscriptions.length > 0 && (
        <Panel>
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-xl space-y-2">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">See the full list</p>
              <h3 className="text-xl font-semibold tracking-tight text-foreground">
                {activeCount} subscription{activeCount === 1 ? "" : "s"} {hasTotal(annual) ? <>costing you <span className="tabular-nums">{formatSum(annual)}</span> a year</> : "found in your email"}
              </h3>
              <p className="text-sm text-foreground/60">
                {activeCount + possibleCount > previewCount && <>We&apos;re showing the merchant for {previewCount} of them. </>}
                Upgrade to see the full list, view costs, and cancel them with one click.
              </p>
            </div>
            <Button className="shrink-0 gap-2 self-start sm:self-auto" onClick={() => openPaywall("generic")}>
              Upgrade to cancel them
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </Panel>
      )}

      {/* Bulk actions: floats at the bottom while anything is selected */}
      {tab === "active" && selected.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4 xl:left-60">
          <div
            role="toolbar"
            aria-label="Selected subscriptions"
            className="pointer-events-auto flex max-w-full items-center gap-2 overflow-x-auto rounded-xl border border-border bg-popover/95 p-2 pl-4 shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop-blur supports-[backdrop-filter]:bg-popover/80"
          >
            <span className="whitespace-nowrap text-sm font-medium tabular-nums text-foreground">{selected.length} selected</span>
            <span className="hidden whitespace-nowrap text-sm text-foreground/60 sm:inline">
              {hasTotal(selectedSavings) && <>· saves <span className="font-medium tabular-nums text-primary">{formatSum(selectedSavings)}/year</span> if canceled</>}
            </span>
            <span className="mx-1 h-5 w-px bg-border" aria-hidden />
            <Button size="sm" className="gap-1.5 whitespace-nowrap" onClick={bulkCancel}>
              <ExternalLink className="h-3.5 w-3.5" />
              Open {selected.length} cancel page{selected.length > 1 ? "s" : ""}
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-foreground/60" onClick={clearSelected} aria-label="Clear selection">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Cancellation steps */}
      <Dialog open={!!modalSub} onOpenChange={open => !open && setModalSub(null)}>
        <DialogContent className="max-w-lg gap-0 overflow-hidden rounded-xl border border-border bg-card p-0">
          {modalSub && (
            <>
              <div className="space-y-6 p-6">
                <DialogHeader>
                  <div className="flex items-center gap-4 text-left">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-background">
                      <ServiceLogo src={modalSub.logo_url} domain={modalSub.domain} name={modalSub.service_name} initials={2} fallbackClassName="text-sm font-semibold text-foreground/60" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <DialogTitle className="text-xl font-semibold tracking-tight text-foreground">{modalSub.service_name}</DialogTitle>
                      {modalSub.plan_details && <p className="text-sm text-foreground/60">{modalSub.plan_details}</p>}
                      <DialogDescription className="text-sm font-medium text-primary">
                        Save <span className="tabular-nums">{formatMoney(modalSub.annual_cents, modalSub.currency)}</span>/year
                      </DialogDescription>
                    </div>
                  </div>
                </DialogHeader>

                <div className="space-y-3">
                  <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">How to cancel</p>
                  <ol className="space-y-2.5">
                    {(modalSub.cancel_instructions && modalSub.cancel_instructions.length > 0
                      ? modalSub.cancel_instructions
                      : ["Visit the cancellation page", "Sign in to your account", "Find “Cancel Subscription” or “Account Settings”", "Confirm cancellation"]
                    ).map((instruction, index) => (
                      <li key={index} className="flex gap-3 text-sm text-foreground/75">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-foreground/[0.05] text-xs font-medium tabular-nums text-foreground/60">{index + 1}</span>
                        <span>{instruction}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <DialogClose asChild>
                  <Button variant="ghost" className="text-foreground/60">Close</Button>
                </DialogClose>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button variant="outline" className="gap-1.5 bg-card" onClick={() => modalSub.cancel_url && window.open(modalSub.cancel_url, '_blank')} disabled={!modalSub.cancel_url}>
                    <ExternalLink className="h-4 w-4" />
                    Go to cancel page
                  </Button>
                  <Button className="gap-1.5" onClick={() => markAsCanceled(modalSub)} disabled={updateStatusMutation.isPending}>
                    <Check className="h-4 w-4" />
                    {updateStatusMutation.isPending ? "Updating..." : "I've canceled this"}
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}

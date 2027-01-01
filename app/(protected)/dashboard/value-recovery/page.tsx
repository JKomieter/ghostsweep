"use client";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { useQuery } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import ServiceLogo from "@/components/service-logo";
import { Copy, ExternalLink, CheckCircle2, Download, AlertTriangle, ShieldCheck, ShieldAlert, ShieldQuestion, Lock, Gift, Ban, Check, Undo2, Eye, EyeOff, ChevronRight, ArrowRight, ArrowDownUp, ListFilter } from "lucide-react";
import type { FoundValue, RiskLevel, ValueView } from "@/queryTypes";
import { toast } from "sonner";
import { NO_MONEY, formatMoney, formatSum, hasMoney, hasTotal, type MoneySum } from "@/lib/money";
import { maskSecret } from "@/lib/found-values";
import { keepWhileSorting, valueQuery } from "../_components/dashboard_queries";
import DeepAuditBanner from "./_components/deep-audit-banner";
import { usePaywall } from "../_components/upgrade_paywall";
import { PageShell, PageHeader, Panel, Pill, EmptyState, type PillTone } from "@/components/app/surface";

// Risk level configuration
const RISK_CONFIG: Record<RiskLevel, { tone: PillTone; icon: typeof ShieldCheck; label: string }> = {
  safe: { tone: "success", icon: ShieldCheck, label: "Verified safe" },
  caution: { tone: "warning", icon: AlertTriangle, label: "Use caution" },
  high_risk: { tone: "danger", icon: ShieldAlert, label: "High risk" },
  unknown: { tone: "neutral", icon: ShieldQuestion, label: "Unverified" },
};

const TABS = [
  { key: "all", label: "All" },
  { key: "gift_card", label: "Gift cards" },
  { key: "coupon", label: "Coupons" },
  { key: "rewards", label: "Rewards" },
  { key: "refund", label: "Refunds" },
];
const SORTS = [
  { key: "value", label: "Highest value" },
  { key: "expiry", label: "Expiring soon" },
  { key: "recent", label: "Recently received" },
];

const VIEWS: { key: ValueView; label: string }[] = [
  { key: "open", label: "To claim or check" },
  { key: "recoverable", label: "Recoverable" },
  { key: "possible", label: "Possible" },
  { key: "expired", label: "Expired" },
  { key: "hidden", label: "Not recoverable" },
  { key: "recovered", label: "Recovered" },
];

/** "14 Mar 2019": the day the email arrived, never the day we scanned it. */
function formatDay(date: string | null | undefined) {
  if (!date) return null;
  const d = new Date(date);
  return isNaN(d.getTime()) ? null : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const CONFIDENCE_CONFIG = {
  high: { label: "High confidence", tone: "success" },
  medium: { label: "Medium: check it", tone: "warning" },
  low: { label: "Low confidence", tone: "neutral" },
} as const;

function ConfidenceLabel({ item }: { item: FoundValue }) {
  // We read the amount from the email; we never check a gift card or voucher's balance with the merchant.
  // A card that was spent still looks "High" from its email, so say what we actually know.
  if ((item.confidence ?? "medium") === "high" && !item.balance_checked && (item.type === "gift_card" || item.has_secret || item.code)) {
    return <Pill tone="neutral">Balance not checked</Pill>;
  }
  const c = CONFIDENCE_CONFIG[item.confidence ?? "medium"];
  return <Pill tone={c.tone}>{c.label}</Pill>;
}

function RiskLabel({ item }: { item: FoundValue }) {
  const config = RISK_CONFIG[(item.risk_level || "unknown") as RiskLevel];
  const RiskIcon = config.icon;
  return <Pill tone={config.tone} icon={<RiskIcon className="h-3 w-3" />}>{config.label}</Pill>;
}

function SecretValue({ value }: { value: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-2">
      <span className="min-w-0 flex-1 break-all font-mono text-base tracking-wide text-foreground">{shown ? value : maskSecret(value)}</span>
      <button type="button" onClick={() => setShown((s) => !s)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-foreground/60 hover:bg-foreground/[0.05] hover:text-foreground" aria-label={shown ? "Hide" : "Show"}>
        {shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        {shown ? "Hide" : "Show"}
      </button>
      <button type="button" onClick={() => { navigator.clipboard.writeText(value); toast.success("Copied"); }} className="inline-flex items-center rounded-md p-1.5 text-foreground/60 hover:bg-foreground/[0.05] hover:text-primary" aria-label="Copy">
        <Copy className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/** Active / Expired / Unknown expiry / Likely expired, from the expiry date and the email's age. */
function ExpiryLabel({ item }: { item: FoundValue }) {
  if (item.status === "recovered") {
    return <Pill tone="info">Recovered</Pill>;
  }
  const state = item.status === "expired" ? "expired" : item.expiry_state ?? "unknown";
  const expires = formatDay(item.expiry_date);
  const [label, tone]: [string, PillTone] =
    state === "expired" ? [expires ? `Expired ${expires}` : "Expired", "danger"]
    : state === "active" ? [expires ? `Active until ${expires}` : "Active", "success"]
    : state === "likely_expired" ? [item.type === "refund" ? "Likely already received" : "Likely expired: check balance", "warning"]
    : ["Unknown expiry", "neutral"];
  return <Pill tone={tone}>{label}</Pill>;
}

const USER_LABEL_TEXT = { not_recoverable: "Marked not recoverable", already_used: "Marked already used", correct: "Confirmed by you" } as const;

/** Item amounts and totals in cents, to the cent, so the items add up to the total shown */
function itemCents(item: FoundValue): number {
  return item.amount_cents ?? Math.round((Number(item.amount) || 0) * 100);
}

const typeLabel = (type: FoundValue["type"]) => type.replace("_", " ");

// Stand-in for details withheld on the free plan. The real value never reaches the browser;
// this only blurs placeholder text so the card keeps its shape.
function Hidden({ placeholder, className = "" }: { placeholder: string; className?: string }) {
  return (
    <span className={`select-none blur-sm ${className}`} aria-label="Hidden until you upgrade">
      {placeholder}
    </span>
  );
}

function ItemLogo({ item, size = "h-10 w-10" }: { item: FoundValue; size?: string }) {
  return (
    <div className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-background`}>
      {item.locked ? (
        <Lock className="h-4 w-4 text-foreground/60" />
      ) : (
        <ServiceLogo src={item.logo_url} name={item.service_name || "?"} fallbackClassName="text-sm font-semibold text-foreground/60" />
      )}
    </div>
  );
}

export default function ValueRecoveryPage() {
  const [tab, setTab] = useState("all");
  const [sort, setSort] = useState("value");
  // The recoverable list by default: its amounts add up to the headline total
  const [view, setView] = useState<ValueView>("recoverable");
  const [selected, setSelected] = useState<string[]>([]);
  const [modalValue, setModalValue] = useState<FoundValue | null>(null);

  const {
    data,
    isLoading: loading,
    error,
  } = useQuery({
    ...valueQuery(tab, sort, view),
    placeholderData: keepWhileSorting(["value-recovery", tab, sort, view], 2),
  });

  const queryClient = useQueryClient();

  // Bulk select
  const toggleSelect = (id: string) => setSelected(sel => sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id]);
  const selectAll = () => setSelected(data?.values?.map((v: FoundValue) => v.id) || []);
  const clearSelected = () => setSelected([]);

  // Bulk recovery mutation
  const bulkRecoveryMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await fetch('/api/dashboard/value-recovery', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, action: 'recover' })
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || 'Failed to mark items as recovered');
      }

      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["value-recovery"] });
      setSelected([]);
    },
    onError: (error: Error) => {
      console.error('Error marking items as recovered:', error);
      alert('Failed to mark items as recovered. Please try again.');
    }
  });

  // Individual recovery mutation
  const individualRecoveryMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch('/api/dashboard/value-recovery', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [id], action: 'recover' })
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || 'Failed to mark item as recovered');
      }

      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["value-recovery"] });
      setModalValue(null);
    },
    onError: (error: Error) => {
      console.error('Error marking item as recovered:', error);
      alert('Failed to mark item as recovered. Please try again.');
    }
  });

  // "Not recoverable" / "Already used" / "Correct", with undo
  const labelMutation = useMutation({
    mutationFn: async ({ id, label }: { id: string; label: FoundValue["user_label"] }) => {
      const res = await fetch("/api/dashboard/value-recovery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(label ? { ids: [id], action: "label", label } : { ids: [id], action: "unlabel" }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't save that");
      return { id, label };
    },
    onSuccess: ({ id, label }) => {
      queryClient.invalidateQueries({ queryKey: ["value-recovery"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] });
      if (label === "not_recoverable" || label === "already_used") {
        toast.success(label === "already_used" ? "Marked as already used" : "Marked as not recoverable", {
          description: "Removed from your total. Find it under Not recoverable.",
          action: { label: "Undo", onClick: () => labelMutation.mutate({ id, label: null }) },
        });
      } else if (label === "correct") {
        toast.success("Thanks, confirmed", { description: "It now counts in your recoverable total." });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const setLabel = (id: string, label: FoundValue["user_label"]) => labelMutation.mutate({ id, label });

  // Bulk mark as recovered
  const markAllRecovered = () => {
    if (!selected.length) return;
    bulkRecoveryMutation.mutate(selected);
  };

  // Individual mark as recovered
  const markAsRecovered = (id: string) => {
    individualRecoveryMutation.mutate(id);
  };

  // Export the current list as CSV (paid plans — free users hit the paywall instead)
  const exportCsv = () => {
    const rows = data?.values ?? [];
    if (!rows.length) return;
    const header = ["Service", "Type", "Amount", "Currency", "Status", "Confidence", "Code", "PIN", "Redemption link", "Expires", "Received", "Found in scan"];
    const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = rows.map((v) => [
      v.service_name, v.type, v.amount, v.currency, v.status, v.confidence, v.code, v.pin, v.redemption_url, v.expiry_date, v.email_date, v.detected_at,
    ].map(escape).join(","));
    const blob = new Blob([[header.map(escape).join(","), ...lines].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ghostsweep-value-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // UI helpers
  const { openPaywall } = usePaywall();
  const previewOnly = data?.previewOnly;
  const previewCount = data?.previewCount || 0;
  const total = data?.total ?? NO_MONEY;
  const possible = data?.possible ?? NO_MONEY;
  const recovered = data?.recoveredCount || 0;
  const count = data?.totalCount || 0;
  const progress = count ? Math.round((recovered / count) * 100) : 0;
  const allSelected = selected.length === (data?.values?.length || 0) && selected.length > 0;
  const values = data?.values ?? [];
  const viewLabel = VIEWS.find(v => v.key === view)?.label;

  return (
    <PageShell>
      <PageHeader
        title="Value recovery"
        description="Gift cards, credits, refunds and rewards we found in your email."
        actions={
          <Button variant="outline" className="gap-2 bg-card" onClick={previewOnly ? () => openPaywall("generic") : exportCsv}>
            {previewOnly ? <Lock className="h-4 w-4" /> : <Download className="h-4 w-4" />}
            Export CSV
          </Button>
        }
      />

      {/* Deep Audit upgrade banner for free users */}
      <DeepAuditBanner />

      {/* Overview */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <div className="space-y-4 border-b border-border p-6 sm:p-8 lg:border-b-0 lg:border-r">
            <div className="space-y-3">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">Recoverable now</p>
              {loading ? (
                <Skeleton className="h-12 w-44" />
              ) : (
                <p className="text-5xl font-semibold tracking-tight tabular-nums text-foreground">{formatSum(total)}</p>
              )}
            </div>
            {!loading && (
              <p className="max-w-lg text-sm leading-relaxed text-foreground/60">
                The sum of the items under Recoverable: gift cards, credits, refunds and balances we&apos;re confident about, and that haven&apos;t expired.
                We can&apos;t see gift card balances, so if you&apos;ve already used one, mark it <span className="font-medium text-foreground/80">Already used</span> and it leaves the total.
              </p>
            )}
            {!loading && total.unknown > 0 && (
              <p className="max-w-lg text-sm leading-relaxed text-foreground/60">
                {total.unknown === 1 ? "One amount has" : `${total.unknown} amounts have`} no currency yet, so {total.unknown === 1 ? "it's" : "they're"} not in
                the total. Your next scan will look for it in the full email.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {!loading && hasMoney(possible) && (
                <button type="button" onClick={() => setView("possible")} className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Pill tone="warning" className="transition-colors hover:bg-amber-500/15">
                    Possible: <span className="tabular-nums">{formatSum(possible)}</span>{hasTotal(possible) ? " to check" : ""}
                    <ArrowRight className="h-3 w-3" />
                  </Pill>
                </button>
              )}
              {previewOnly && hasTotal(total) && (
                <Button className="gap-2" onClick={() => openPaywall("value")}>
                  <Lock className="h-4 w-4" />
                  {formatSum(total)} found, unlock to claim
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-center gap-4 p-6 sm:p-8">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">Recovery status</span>
              <span className="text-sm font-medium tabular-nums text-foreground">{progress}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-foreground/[0.07]" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out" style={{ width: `${progress}%` }} />
            </div>
            <div className="flex items-center gap-2 text-sm text-foreground/60">
              <CheckCircle2 className="h-4 w-4 text-primary" />
              {loading ? <Skeleton className="h-4 w-28" /> : <span className="tabular-nums">{recovered} of {count} items processed</span>}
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
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={view} onValueChange={(v) => setView(v as ValueView)}>
            <SelectTrigger className="h-10 w-auto min-w-[170px] bg-card text-sm" aria-label="Show">
              <ListFilter className="h-4 w-4 text-foreground/60" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VIEWS.map(v => <SelectItem key={v.key} value={v.key}>{v.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger className="h-10 w-auto min-w-[170px] bg-card text-sm" aria-label="Sort">
              <ArrowDownUp className="h-4 w-4 text-foreground/60" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORTS.map(s => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* List */}
      <Panel flush>
        <header className="flex items-center gap-4 border-b border-border px-4 py-3 sm:px-5">
          <Checkbox
            checked={allSelected ? true : selected.length > 0 ? "indeterminate" : false}
            onCheckedChange={() => (allSelected ? clearSelected() : selectAll())}
            aria-label="Select all"
            disabled={previewOnly || values.length === 0}
          />
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <h2 className="truncate text-sm font-semibold text-foreground">{viewLabel}</h2>
            {!loading && <span className="text-sm tabular-nums text-foreground/60">{values.length}</span>}
          </div>
          <Button
            variant={previewOnly ? "default" : "outline"}
            size="sm"
            className="h-8 shrink-0 gap-1.5 whitespace-nowrap"
            disabled={!previewOnly && (!selected.length || bulkRecoveryMutation.isPending)}
            onClick={previewOnly ? () => openPaywall("value") : markAllRecovered}
          >
            {previewOnly ? <Lock className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">
              {previewOnly ? "Upgrade to recover" : bulkRecoveryMutation.isPending ? "Processing..." : selected.length ? `Mark ${selected.length} recovered` : "Mark selected recovered"}
            </span>
            <span className="sm:hidden">
              {previewOnly ? "Upgrade" : bulkRecoveryMutation.isPending ? "..." : "Recovered"}
            </span>
          </Button>
        </header>

        {error ? (
          <EmptyState
            icon={<AlertTriangle className="h-5 w-5" />}
            title="We couldn't load your items"
            body={typeof error === "string" ? error : error?.message}
          />
        ) : loading ? (
          <ul className="divide-y divide-border" aria-label="Loading items">
            {Array.from({ length: 5 }).map((_, i) => (
              <li key={i} className="flex items-center gap-4 px-4 py-5 sm:px-5">
                <Skeleton className="h-4 w-4" />
                <Skeleton className="h-10 w-10 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-64 max-w-full" />
                </div>
                <Skeleton className="h-6 w-16" />
              </li>
            ))}
          </ul>
        ) : values.length === 0 ? (
          <EmptyState
            icon={<Gift className="h-5 w-5" />}
            title={view === "open" ? "Nothing to claim right now" : "Nothing here"}
          />
        ) : (
          <ul className="divide-y divide-border">
            {values.map((item: FoundValue) => {
              const isSelected = selected.includes(item.id);
              const received = formatDay(item.email_date);
              return (
                <li
                  key={item.id}
                  className={`animate-content-in group flex cursor-pointer gap-4 px-4 py-5 transition-colors sm:px-5 ${isSelected ? "bg-primary/[0.04]" : "hover:bg-foreground/[0.015]"}`}
                  onClick={() => setModalValue(item)}
                >
                  <div className="pt-3" onClick={e => e.stopPropagation()}>
                    <Checkbox checked={isSelected} onCheckedChange={() => toggleSelect(item.id)} aria-label={`Select ${item.service_name ?? "item"}`} />
                  </div>

                  <ItemLogo item={item} />

                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <h3 className="truncate text-[15px] font-medium text-foreground">
                          {item.locked ? <Hidden placeholder="Hidden merchant" /> : item.service_name || "Unknown"}
                        </h3>
                        <p className="text-[13px] text-foreground/60">
                          <span className="capitalize">{typeLabel(item.type)}</span>
                          <span aria-hidden className="mx-1.5">·</span>
                          {received ? `Received ${received}` : "Received date unknown"}
                          {(item.duplicate_count ?? 0) > 0 && (
                            <span className="text-foreground/60"> · {item.duplicate_count} earlier reminder{item.duplicate_count === 1 ? "" : "s"} merged</span>
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <p className="text-lg font-semibold tracking-tight tabular-nums text-foreground">{formatMoney(itemCents(item), item.currency)}</p>
                        <ChevronRight className="h-4 w-4 text-foreground/25 transition-transform group-hover:translate-x-0.5" aria-hidden />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <ExpiryLabel item={item} />
                      <ConfidenceLabel item={item} />
                      <RiskLabel item={item} />
                      {previewOnly && item.has_secret && (
                        item.locked ? (
                          <Pill tone="warning" icon={<Lock className="h-3 w-3" />}>Code locked</Pill>
                        ) : (
                          <Pill tone="success" icon={<Gift className="h-3 w-3" />}>Free unlock: code revealed</Pill>
                        )
                      )}
                    </div>

                    {/* Corrections: kept as labels to improve the rules (never the email itself) */}
                    <div className="flex flex-wrap items-center gap-1" onClick={e => e.stopPropagation()}>
                      {item.detected_used ? (
                        <>
                          <span className="text-xs text-foreground/60">
                            Already used: an email{formatDay(item.used_evidence_date) ? ` from ${formatDay(item.used_evidence_date)}` : ""} shows this code was redeemed
                          </span>
                          <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs text-foreground/60 hover:text-foreground" disabled={labelMutation.isPending} onClick={() => setLabel(item.id, "correct")}>
                            <Undo2 className="h-3 w-3" /> Not used, put it back
                          </Button>
                        </>
                      ) : item.user_label ? (
                        <>
                          <span className="text-xs text-foreground/60">{USER_LABEL_TEXT[item.user_label]}</span>
                          <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs text-foreground/60 hover:text-foreground" disabled={labelMutation.isPending} onClick={() => setLabel(item.id, null)}>
                            <Undo2 className="h-3 w-3" /> Undo
                          </Button>
                        </>
                      ) : item.status !== "recovered" ? (
                        <>
                          <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs text-foreground/60 hover:text-foreground" disabled={labelMutation.isPending} onClick={() => setLabel(item.id, "not_recoverable")}>
                            <Ban className="h-3 w-3" /> Not recoverable
                          </Button>
                          <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs text-foreground/60 hover:text-foreground" disabled={labelMutation.isPending} onClick={() => setLabel(item.id, "already_used")}>
                            <CheckCircle2 className="h-3 w-3" /> Already used
                          </Button>
                          <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs text-foreground/60 hover:text-foreground" disabled={labelMutation.isPending} onClick={() => setLabel(item.id, "correct")}>
                            <Check className="h-3 w-3" /> Correct
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {/* Free tier teaser */}
      {previewOnly && count > previewCount && (
        <Panel tone="warning">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-xl space-y-2">
              <p className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                <Lock className="h-3 w-3" />
                More in your history
              </p>
              <h3 className="text-xl font-semibold tracking-tight text-foreground">
                {hasTotal(total) ? (
                  <>Your Quick Scan found <span className="tabular-nums">{formatSum(total)}</span> across {count} items</>
                ) : (
                  <>Your Quick Scan found {count} items from the last 2 years</>
                )}
              </h3>
              <p className="text-sm text-foreground/60">
                You&apos;re only seeing <span className="font-medium text-foreground">{previewCount}</span> of them. Our Deep Audit goes back 5 years
                and unlocks gift cards, coupons, rewards points, and refunds hiding deeper in your inbox.
              </p>
            </div>
            <Button className="shrink-0 gap-2 self-start sm:self-auto" onClick={() => openPaywall("value")}>
              {hasTotal(total) ? `Unlock to claim ${formatSum(total)}` : `Unlock all ${count} items`}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </Panel>
      )}

      {/* Item details */}
      <Dialog open={!!modalValue} onOpenChange={open => !open && setModalValue(null)}>
        <DialogContent className="max-h-[90vh] max-w-xl gap-0 overflow-y-auto rounded-xl border border-border bg-card p-0">
          {modalValue && (
            <>
              <div className="space-y-5 p-6 pb-5">
                <DialogHeader>
                  <div className="flex items-start gap-4 pr-6 text-left">
                    <ItemLogo item={modalValue} size="h-12 w-12" />
                    <div className="min-w-0 space-y-0.5">
                      <DialogTitle className="truncate text-xl font-semibold tracking-tight text-foreground">
                        {modalValue.locked ? <Hidden placeholder="Hidden merchant" /> : modalValue.service_name}
                      </DialogTitle>
                      <p className="text-sm capitalize text-foreground/60">{typeLabel(modalValue.type)}</p>
                    </div>
                  </div>
                </DialogHeader>

                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">Estimated value</p>
                  <p className="text-4xl font-semibold tracking-tight tabular-nums text-foreground">{formatMoney(itemCents(modalValue), modalValue.currency)}</p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <ExpiryLabel item={modalValue} />
                  <ConfidenceLabel item={modalValue} />
                  <RiskLabel item={modalValue} />
                </div>
              </div>

              {/* Risk Warning */}
              {(modalValue.risk_level === "high_risk" || modalValue.risk_level === "caution") && (
                <div className={`mx-6 mb-5 rounded-lg border p-4 ${modalValue.risk_level === "high_risk" ? "border-red-500/25 bg-red-500/[0.06]" : "border-amber-500/30 bg-amber-500/[0.06]"}`}>
                  <div className="flex items-start gap-3">
                    {modalValue.risk_level === "high_risk" ? (
                      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
                    )}
                    <div className="space-y-1">
                      <h4 className={`text-sm font-semibold ${modalValue.risk_level === "high_risk" ? "text-red-700 dark:text-red-400" : "text-amber-800 dark:text-amber-400"}`}>
                        {modalValue.risk_level === "high_risk" ? "High risk: do not use" : "Proceed with caution"}
                      </h4>
                      <p className="text-sm text-foreground/70">
                        {modalValue.warning_message || (
                          modalValue.risk_level === "high_risk"
                            ? "This value has been flagged as potentially harmful. It may be fraudulent, phishing-related, or from an untrusted source. We strongly recommend not using this code or link."
                            : "This value has not been fully verified. Please verify the source before redeeming. Check that the sender email matches the official service."
                        )}
                      </p>
                      {modalValue.risk_level === "high_risk" && (
                        <p className="pt-1 text-xs text-red-700 dark:text-red-300">
                          <strong>Safety tips:</strong> Do not click links from unknown senders. Never share personal information. Report suspicious emails to the service provider.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Code, PIN and link */}
              <div className="space-y-3 border-t border-border px-6 py-5">
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">Secure data</p>
                {/* High-risk items: block access to codes */}
                {modalValue.risk_level === "high_risk" ? (
                  <div className="space-y-1 rounded-lg border border-red-500/20 bg-red-500/[0.04] p-4">
                    <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
                      <ShieldAlert className="h-4 w-4" />
                      <span className="text-sm font-medium">Access blocked</span>
                    </div>
                    <p className="text-xs text-foreground/60">
                      For your safety, codes and links from high-risk sources are hidden.
                      If you believe this is a mistake, please verify with the original sender.
                    </p>
                  </div>
                ) : modalValue.locked && modalValue.has_secret ? (
                  <div className="space-y-3 rounded-lg border border-border bg-background p-4">
                    <div className="flex items-center gap-2 text-foreground">
                      <Lock className="h-4 w-4 text-foreground/60" />
                      <span className="text-sm font-medium">Code and redemption link locked</span>
                    </div>
                    <p className="text-xs text-foreground/60">
                      We found the code for this {modalValue.currency ? `${formatMoney(itemCents(modalValue), modalValue.currency)} ` : ""}{typeLabel(modalValue.type)}. Unlock it, and every other item we found, to redeem it.
                    </p>
                    <Button size="sm" onClick={() => { setModalValue(null); openPaywall("value"); }}>
                      Unlock code
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {modalValue.code && (
                      <div className="space-y-1.5">
                        <p className="text-xs text-foreground/60">Code</p>
                        <SecretValue value={modalValue.code} />
                      </div>
                    )}
                    {modalValue.pin && (
                      <div className="space-y-1.5">
                        <p className="text-xs text-foreground/60">PIN</p>
                        <SecretValue value={modalValue.pin} />
                      </div>
                    )}
                    {modalValue.redemption_url && (
                      <div className="space-y-1.5">
                        <p className="text-xs text-foreground/60">Link</p>
                        <a href={modalValue.redemption_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 break-all text-sm font-medium text-primary hover:underline underline-offset-2">
                          Redemption URL <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    )}
                    {!modalValue.code && !modalValue.pin && !modalValue.redemption_url && (
                      <p className="text-sm text-foreground/60">No codes extracted.</p>
                    )}
                  </div>
                )}
              </div>

              {/* Where it came from */}
              <div className="border-t border-border">
                <p className="px-6 pt-5 text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">From the email</p>
                <dl className="divide-y divide-border">
                  {[
                    { label: "Subject", value: modalValue.locked ? <Hidden placeholder="Your order confirmation" /> : modalValue.email_subject || "No subject" },
                    { label: "Sender", value: modalValue.locked ? <Hidden placeholder="rewards@merchant.com" /> : modalValue.email_from || "Unknown" },
                    { label: "Received", value: formatDay(modalValue.email_date) ?? "Unknown" },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-6 px-6 py-3">
                      <dt className="shrink-0 text-sm text-foreground/60">{row.label}</dt>
                      <dd className="min-w-0 truncate text-right text-sm font-medium text-foreground">{row.value}</dd>
                    </div>
                  ))}
                </dl>
                <div className="px-6 pb-5 pt-2">
                  {modalValue.email_body_snippet ? (
                    <blockquote className="border-l-2 border-border pl-4 text-sm leading-relaxed text-foreground/60">
                      &quot;{modalValue.email_body_snippet}&quot;
                    </blockquote>
                  ) : (
                    <p className="text-sm text-foreground/60">No snippet available.</p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-border px-6 py-3 text-xs tabular-nums text-foreground/60">
                <span>Found in scan on {formatDay(modalValue.detected_at) ?? "-"}</span>
                <span className="font-mono">ID {modalValue.id.slice(0, 8)}</span>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-border bg-muted/30 p-4 sm:flex-row sm:justify-end sm:px-6">
                <DialogClose asChild>
                  <Button variant="ghost" className="text-foreground/60">Close</Button>
                </DialogClose>
                {modalValue.risk_level === "high_risk" ? (
                  <Button variant="outline" disabled title="Cannot mark high-risk items as recovered for your safety" className="gap-2">
                    <ShieldAlert className="h-4 w-4" />
                    Blocked for safety
                  </Button>
                ) : (
                  <Button disabled={individualRecoveryMutation.isPending} onClick={() => modalValue && markAsRecovered(modalValue.id)}>
                    {individualRecoveryMutation.isPending ? "Processing..." : "Mark as recovered"}
                  </Button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}

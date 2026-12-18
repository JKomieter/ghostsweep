
"use client";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { useQuery } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Copy, ExternalLink, CheckCircle2, RefreshCw, Filter, Download, AlertTriangle, ShieldCheck, ShieldAlert, ShieldQuestion, Lock, Gift, Ban, Check, Undo2, Eye, EyeOff } from "lucide-react";
import type { ValueRecoveryQueryResult, FoundValue, RiskLevel, ValueView } from "@/queryTypes";
import { toast } from "sonner";
import { formatCents } from "@/lib/subscriptions";
import { maskSecret } from "@/lib/found-values";
import DeepAuditBanner from "./_components/deep-audit-banner";
import { usePaywall } from "../_components/upgrade_paywall";

// Risk level configuration
const RISK_CONFIG: Record<RiskLevel, { color: string; bgColor: string; borderColor: string; icon: typeof ShieldCheck; label: string }> = {
  safe: { color: "text-emerald-600 dark:text-emerald-400", bgColor: "bg-emerald-500/10", borderColor: "border-emerald-500/30", icon: ShieldCheck, label: "Verified Safe" },
  caution: { color: "text-amber-700 dark:text-amber-400", bgColor: "bg-amber-500/10", borderColor: "border-amber-500/30", icon: AlertTriangle, label: "Use Caution" },
  high_risk: { color: "text-red-600 dark:text-red-400", bgColor: "bg-red-500/10", borderColor: "border-red-500/30", icon: ShieldAlert, label: "High Risk" },
  unknown: { color: "text-foreground/55", bgColor: "bg-foreground/5", borderColor: "border-foreground/10", icon: ShieldQuestion, label: "Unverified" },
};

const TABS = [
  { key: "all", label: "All" },
  { key: "gift_card", label: "Gift Cards" },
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
  high: { label: "High confidence", className: "border-emerald-500/30 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10" },
  medium: { label: "Medium: check it", className: "border-amber-500/30 text-amber-700 dark:text-amber-400 bg-amber-500/10" },
  low: { label: "Low confidence", className: "border-foreground/15 text-foreground/55 bg-foreground/5" },
} as const;

function ConfidenceLabel({ item }: { item: FoundValue }) {
  // We read the amount from the email; we never check a gift card or voucher's balance with the merchant.
  // A card that was spent still looks "High" from its email, so say what we actually know.
  if ((item.confidence ?? "medium") === "high" && !item.balance_checked && (item.type === "gift_card" || item.has_secret || item.code)) {
    return <span className="text-[10px] font-medium px-2 py-0.5 rounded-md border border-foreground/15 text-foreground/65 bg-foreground/5">Balance not checked</span>;
  }
  const c = CONFIDENCE_CONFIG[item.confidence ?? "medium"];
  return <span className={`text-[10px] font-medium px-2 py-0.5 rounded-md border ${c.className}`}>{c.label}</span>;
}

function SecretValue({ value }: { value: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-lg text-emerald-600 dark:text-emerald-400 tracking-wide break-all">{shown ? value : maskSecret(value)}</span>
      <button type="button" onClick={() => setShown((s) => !s)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-foreground/60 hover:bg-foreground/[0.05] hover:text-foreground" aria-label={shown ? "Hide" : "Show"}>
        {shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        {shown ? "Hide" : "Show"}
      </button>
      <button type="button" onClick={() => { navigator.clipboard.writeText(value); toast.success("Copied"); }} className="inline-flex items-center rounded-md p-1 text-foreground/40 hover:text-emerald-600 dark:hover:text-emerald-400" aria-label="Copy">
        <Copy className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/** Active / Expired / Unknown expiry / Likely expired, from the expiry date and the email's age. */
function ExpiryLabel({ item }: { item: FoundValue }) {
  if (item.status === "recovered") {
    return <span className="text-[10px] font-medium px-2 py-0.5 rounded-md border border-blue-500/30 text-blue-600 dark:text-blue-400 bg-blue-500/10">Recovered</span>;
  }
  const state = item.status === "expired" ? "expired" : item.expiry_state ?? "unknown";
  const expires = formatDay(item.expiry_date);
  const [label, className] =
    state === "expired" ? [expires ? `Expired ${expires}` : "Expired", "border-red-500/30 text-red-600 dark:text-red-400 bg-red-500/10"]
    : state === "active" ? [expires ? `Active until ${expires}` : "Active", "border-emerald-500/30 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10"]
    : state === "likely_expired" ? [item.type === "refund" ? "Likely already received" : "Likely expired: check balance", "border-amber-500/30 text-amber-700 dark:text-amber-400 bg-amber-500/10"]
    : ["Unknown expiry", "border-foreground/15 text-foreground/60 bg-foreground/5"];
  return <span className={`text-[10px] font-medium px-2 py-0.5 rounded-md border ${className}`}>{label}</span>;
}

const USER_LABEL_TEXT = { not_recoverable: "Marked not recoverable", already_used: "Marked already used", correct: "Confirmed by you" } as const;

/** Item amounts and totals in cents, to the cent, so the items add up to the total shown */
function itemCents(item: FoundValue): number {
  return item.amount_cents ?? Math.round((Number(item.amount) || 0) * 100);
}

// Stand-in for details withheld on the free plan. The real value never reaches the browser;
// this only blurs placeholder text so the card keeps its shape.
function Hidden({ placeholder, className = "" }: { placeholder: string; className?: string }) {
  return (
    <span className={`select-none blur-sm ${className}`} aria-label="Hidden until you upgrade">
      {placeholder}
    </span>
  );
}

export default function ValueRecoveryPage() {
  const [tab, setTab] = useState("all");
  const [sort, setSort] = useState("value");
  // The recoverable list by default: its amounts add up to the headline total
  const [view, setView] = useState<ValueView>("recoverable");
  const [selected, setSelected] = useState<string[]>([]);
  const [modalValue, setModalValue] = useState<FoundValue | null>(null);

  // Fetch value-recovery data with useQuery
  const {
    data,
    isLoading: loading,
    error,
    // refetch,
  } = useQuery<ValueRecoveryQueryResult, Error>({
    queryKey: ["value-recovery", tab, sort, view],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (tab !== "all") params.set("type", tab);
      if (sort) params.set("sort", sort);
      params.set("view", view);
      const res = await fetch(`/api/dashboard/value-recovery?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load value recovery data.");
      return res.json();
    },
  });

  const queryClient = useQueryClient();

  // Plan query for trial eligibility
  // const { data: planData } = useQuery<{ current_plan: string }>({
  //   queryKey: ["plan"],
  //   queryFn: async () => {
  //     const res = await fetch("/api/plan");
  //     if (!res.ok) throw new Error("Failed to fetch plan");
  //     return res.json();
  //   },
  // });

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
    const header = ["Service", "Type", "Amount (USD)", "Status", "Confidence", "Code", "PIN", "Redemption link", "Expires", "Received", "Found in scan"];
    const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = rows.map((v) => [
      v.service_name, v.type, v.amount, v.status, v.confidence, v.code, v.pin, v.redemption_url, v.expiry_date, v.email_date, v.detected_at,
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
  const total = data?.totalCents || 0;
  const possible = data?.possibleCents || 0;
  const recovered = data?.recoveredCount || 0;
  const count = data?.totalCount || 0;
  const progress = count ? Math.round((recovered / count) * 100) : 0;
  const allSelected = selected.length === (data?.values?.length || 0) && selected.length > 0;


  // Only show a simple empty state inside the grid if there are no values

  return (

    <main className="min-h-screen bg-background p-4 md:p-10">
      <div className="container mx-auto max-w-5xl">
      
      {/* Deep Audit upgrade banner for free users */}
      <DeepAuditBanner />
      
      <div className="rounded-lg border border-foreground/10 bg-card mb-10">
        <div className="p-6 sm:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-8">
          <div>
            <div className="text-xs text-foreground/50 mb-4 font-medium">Recoverable now</div>
            <div className="text-3xl font-mono font-medium tabular-nums text-foreground flex items-baseline gap-3">
              <span className="text-emerald-600 dark:text-emerald-400">
                {loading ? <Skeleton className="h-10 w-32" /> : (
                    formatCents(total)
                )}
              </span>
              <span className="text-lg font-normal text-foreground/55">recoverable</span>
            </div>
            {!loading && (
              <p className="mt-2 text-xs text-foreground/55 max-w-sm">
                The sum of the items under Recoverable: gift cards, credits, refunds and balances we&apos;re confident about, and that haven&apos;t expired.
                We can&apos;t see gift card balances, so if you&apos;ve already used one, mark it <span className="font-medium">Already used</span> and it leaves the total.
              </p>
            )}
            {!loading && possible > 0 && (
              <button type="button" onClick={() => setView("possible")} className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-500/15 transition">
                Possible: {formatCents(possible)} to check →
              </button>
            )}
            {previewOnly && total > 0 && (
              <button
                type="button"
                onClick={() => openPaywall("value")}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
              >
                <Lock className="h-4 w-4" />
                {formatCents(total)} found — unlock to claim
              </button>
            )}
          </div>
          <div className="flex flex-col gap-3 min-w-[240px]">
             <div className="flex items-center justify-between text-xs text-foreground/50 font-medium">
                <span>Recovery Status</span>
                <span className="text-emerald-600 dark:text-emerald-400">{progress}%</span>
             </div>
            <Progress value={progress} className="h-2 bg-foreground/10"  />
            <div className="flex items-center gap-2 text-sm text-foreground/60">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              {loading ? <Skeleton className="h-4 w-20" /> : <span className="text-xs font-mono">{recovered} / {count} items processed</span>}
            </div>
          </div>
        </div>
      </div>

      {/* Filters and sort */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 mb-8 px-4 sm:px-6 py-4 rounded-lg bg-card border border-foreground/10">
        <div className="w-full lg:w-auto overflow-x-auto pb-2 lg:pb-0 scrollbar-hide">
          <Tabs value={tab} onValueChange={setTab} className="w-full">
            <TabsList className="bg-background/40 border border-foreground/10 w-full justify-start md:justify-center lg:justify-start min-w-max">
              {TABS.map(t => (
                <TabsTrigger 
                  key={t.key} 
                  value={t.key} 
                  className="data-[state=active]:bg-emerald-500/20 data-[state=active]:text-emerald-700 dark:data-[state=active]:text-emerald-300 min-w-[80px]"
                >
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 text-foreground/70 hover:text-foreground hover:bg-foreground/10">
                  <Filter className="mr-2 h-3.5 w-3.5" />
                  {SORTS.find(s => s.key === sort)?.label}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="bg-card border-foreground/10 text-foreground">
                {SORTS.map(s => <DropdownMenuItem key={s.key} onClick={() => setSort(s.key)} className="focus:bg-foreground/10 cursor-pointer">{s.label}</DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu>

            <div className="h-4 w-px bg-foreground/10 mx-1" />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 text-foreground/70 hover:text-foreground hover:bg-foreground/10">
                  <RefreshCw className="mr-2 h-3.5 w-3.5" />
                  {VIEWS.find(v => v.key === view)?.label}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="bg-card border-foreground/10 text-foreground">
                {VIEWS.map(v => (
                  <DropdownMenuItem key={v.key} onClick={() => setView(v.key)} className="focus:bg-foreground/10 cursor-pointer">{v.label}</DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" className="h-8 text-foreground/70 hover:text-foreground hover:bg-foreground/10" onClick={allSelected ? clearSelected : selectAll} disabled={previewOnly}>
              <Checkbox checked={allSelected} className="mr-2 border-foreground/30 data-[state=checked]:bg-emerald-500 data-[state=checked]:border-emerald-500" /> {allSelected ? "Clear" : "All"}
            </Button>
            
            <Button 
              variant="outline" 
              size="sm" 
              className="h-8 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 hover:text-emerald-800 dark:hover:text-emerald-200" 
              disabled={!previewOnly && (!selected.length || bulkRecoveryMutation.isPending)}
              onClick={previewOnly ? () => openPaywall("value") : markAllRecovered}
            >
              <span className="hidden sm:inline">
                {previewOnly ? "Upgrade to Recover" : bulkRecoveryMutation.isPending ? "Processing..." : "Recover Selected"}
              </span>
              <span className="sm:hidden">
                {previewOnly ? "Upgrade" : bulkRecoveryMutation.isPending ? "..." : "Recover"}
              </span>
            </Button>
            
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8 text-foreground/50 hover:text-foreground hover:bg-foreground/10">
                  <Download className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="bg-card border-foreground/10 text-foreground">
                <DropdownMenuItem onClick={previewOnly ? () => openPaywall("generic") : exportCsv} className="focus:bg-foreground/10 cursor-pointer">
                  {previewOnly && <Lock className="mr-2 h-3.5 w-3.5" />}Export CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Error */}
      {error && <Alert variant="destructive" className="mb-4 bg-red-900/20 border-red-900/50 text-red-800 dark:text-red-200"><AlertTitle>Error</AlertTitle><AlertDescription>{typeof error === 'string' ? error : error?.message}</AlertDescription></Alert>}

      {/* Value cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-40 w-full rounded-lg bg-foreground/5" />)
        ) : data?.values && data.values.length > 0 ? (
          data.values.map((item: FoundValue) => (
            <div key={item.id} className="animate-content-in group relative rounded-lg border border-foreground/10 bg-card p-6 transition duration-300 hover:bg-foreground/5 hover:border-foreground/20 cursor-pointer" onClick={() => setModalValue(item)}>
              <div className="absolute top-6 right-6 opacity-0 group-hover:opacity-100 transition-opacity">
                 <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full bg-foreground/10 text-foreground hover:bg-foreground/20"><ExternalLink className="h-4 w-4" /></Button>
              </div>
              
              <div className="flex items-start gap-5">
                <div className="pt-1" onClick={e => e.stopPropagation()}>
                    <Checkbox checked={selected.includes(item.id)} onCheckedChange={() => toggleSelect(item.id)} className="h-5 w-5 border-foreground/20 data-[state=checked]:bg-emerald-500 data-[state=checked]:border-emerald-500 rounded-md" />
                </div>
                
                <div className="h-12 w-12 rounded-lg bg-foreground/5 p-2 border border-foreground/10 flex items-center justify-center">
                    {item.locked ? (
                        <Lock className="h-5 w-5 text-foreground/55" />
                    ) : item.logo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            src={item.logo_url}
                            alt="logo"
                            className="h-full w-full object-contain opacity-80 group-hover:opacity-100 transition-opacity"
                            onError={e => {
                                (e.currentTarget as HTMLImageElement).style.display = "none";
                            }}
                        />
                    ) : (
                        <span className="text-2xl font-bold text-foreground/70">
                            {item.service_name?.charAt(0).toUpperCase() || "?"}
                        </span>
                    )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-1">
                    <h3 className="font-semibold text-foreground text-lg truncate pr-8">
                      {item.locked ? <Hidden placeholder="Hidden merchant" /> : item.service_name || "Unknown"}
                    </h3>
                  </div>
                  
                  <div className="flex items-center gap-2 mb-4 flex-wrap">
                     <Badge variant="secondary" className="bg-foreground/5 hover:bg-foreground/10 text-foreground/60 border border-foreground/10 font-mono text-xs">{item.type.replace("_", " ")}</Badge>
                     <ExpiryLabel item={item} />
                     <ConfidenceLabel item={item} />
                     {/* Risk Level Badge */}
                     {(() => {
                        const riskLevel = (item.risk_level || "unknown") as RiskLevel;
                        const config = RISK_CONFIG[riskLevel];
                        const RiskIcon = config.icon;
                        return (
                          <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md border ${config.borderColor} ${config.color} ${config.bgColor}`}>
                            <RiskIcon className="h-3 w-3" />
                            {config.label}
                          </span>
                        );
                     })()}
                  </div>

                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-mono font-medium tabular-nums text-foreground group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors">{formatCents(itemCents(item))}</span>
                  </div>
                   <div className="text-xs text-foreground/55 mt-2">
                     {formatDay(item.email_date) ? `Received ${formatDay(item.email_date)}` : "Received date unknown"}
                     {(item.duplicate_count ?? 0) > 0 && (
                       <span className="text-foreground/45"> · {item.duplicate_count} earlier reminder{item.duplicate_count === 1 ? "" : "s"} merged</span>
                     )}
                   </div>
                   {previewOnly && item.has_secret && (
                     item.locked ? (
                       <div className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                         <Lock className="h-3 w-3" /> Code locked
                       </div>
                     ) : (
                       <div className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                         <Gift className="h-3 w-3" /> Free unlock — code revealed
                       </div>
                     )
                   )}

                   {/* Corrections: kept as labels to improve the rules (never the email itself) */}
                   <div className="mt-4 flex flex-wrap items-center gap-1.5" onClick={e => e.stopPropagation()}>
                     {item.detected_used ? (
                       <>
                         <span className="text-[11px] text-foreground/55">
                           Already used: an email{formatDay(item.used_evidence_date) ? ` from ${formatDay(item.used_evidence_date)}` : ""} shows this code was redeemed
                         </span>
                         <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px] text-foreground/60 hover:text-foreground" disabled={labelMutation.isPending} onClick={() => setLabel(item.id, "correct")}>
                           <Undo2 className="mr-1 h-3 w-3" /> Not used, put it back
                         </Button>
                       </>
                     ) : item.user_label ? (
                       <>
                         <span className="text-[11px] text-foreground/55">{USER_LABEL_TEXT[item.user_label]}</span>
                         <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px] text-foreground/60 hover:text-foreground" disabled={labelMutation.isPending} onClick={() => setLabel(item.id, null)}>
                           <Undo2 className="mr-1 h-3 w-3" /> Undo
                         </Button>
                       </>
                     ) : item.status !== "recovered" ? (
                       <>
                         <Button variant="outline" size="sm" className="h-7 px-2 text-[11px] border-foreground/10 text-foreground/65" disabled={labelMutation.isPending} onClick={() => setLabel(item.id, "not_recoverable")}>
                           <Ban className="mr-1 h-3 w-3" /> Not recoverable
                         </Button>
                         <Button variant="outline" size="sm" className="h-7 px-2 text-[11px] border-foreground/10 text-foreground/65" disabled={labelMutation.isPending} onClick={() => setLabel(item.id, "already_used")}>
                           <CheckCircle2 className="mr-1 h-3 w-3" /> Already used
                         </Button>
                         <Button variant="outline" size="sm" className="h-7 px-2 text-[11px] border-foreground/10 text-foreground/65" disabled={labelMutation.isPending} onClick={() => setLabel(item.id, "correct")}>
                           <Check className="mr-1 h-3 w-3" /> Correct
                         </Button>
                       </>
                     ) : null}
                   </div>
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="col-span-full text-center text-foreground/60 py-12">
            {view === "open" ? "Nothing to claim right now." : "Nothing here."}
          </div>
        )}
        
        {/* Free tier teaser */}
        {previewOnly && count > previewCount && (
          <div className="col-span-full mt-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-8 text-center relative overflow-hidden">
            <div className="relative z-10">
              <div className="inline-flex items-center gap-2 mb-4 px-3 py-1.5 rounded-md bg-amber-500/20 border border-amber-500/30">
                <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                  🔒 More Hidden In Your History
                </span>
              </div>
              <h3 className="text-xl text-foreground font-semibold mb-3">
                {total > 0 ? (
                  <>Your Quick Scan found <span className="text-amber-700 dark:text-amber-400">{formatCents(total)}</span> across {count} items</>
                ) : (
                  <>Your Quick Scan found <span className="text-amber-700 dark:text-amber-400">{count} items</span> from the last 2 years</>
                )}
              </h3>
              <p className="text-foreground/60 mb-2 max-w-md mx-auto">
                You&apos;re only seeing <span className="text-foreground font-medium">{previewCount}</span> of them. 
                Our <span className="text-amber-700 dark:text-amber-300 font-medium">Deep Audit</span> goes back <span className="text-amber-700 dark:text-amber-300 font-medium">5 years</span>.
              </p>
              <p className="text-foreground/55 text-sm mb-6">
                Unlock gift cards, coupons, rewards points, and refunds hiding deeper in your inbox.
              </p>
              <button type="button" onClick={() => openPaywall("value")} className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary hover:bg-primary/90 px-6 py-3 text-sm font-semibold text-primary-foreground transition">
                <span>{total > 0 ? `Unlock to claim ${formatCents(total)}` : `Unlock all ${count} items`}</span>
                <span>→</span>
              </button>
            </div>
          </div>
        )}
        {/* Modal for value details */}
        <Dialog open={!!modalValue} onOpenChange={open => !open && setModalValue(null)}>
          <DialogContent className="max-w-xl p-0 bg-card border border-foreground/10 rounded-lg overflow-hidden">
             
             {modalValue && (
             <>
              <div className="p-6 pb-0">
                  <DialogHeader>
                    <div className="flex items-start justify-between gap-4 mb-4">
                        <div className="flex items-start gap-4">
                            <div className="h-14 w-14 rounded-lg bg-foreground/5 border border-foreground/10 flex items-center justify-center p-2">
                              {modalValue.locked ? (
                                <Lock className="h-6 w-6 text-foreground/55" />
                              ) : modalValue.logo_url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={modalValue.logo_url} alt="logo" className="h-full w-full object-contain" />
                              ) : (
                                <span className="text-3xl font-bold text-foreground/70">
                                  {modalValue.service_name?.charAt(0).toUpperCase() || "?"}
                                </span>
                              )}
                            </div>
                            <div>
                                <DialogTitle className="text-xl font-semibold text-foreground tracking-tight mb-1">
                                  {modalValue.locked ? <Hidden placeholder="Hidden merchant" /> : modalValue.service_name}
                                </DialogTitle>
                                <div className="flex items-center gap-2 flex-wrap">
                                     <Badge variant="outline" className="text-xs bg-foreground/5 border-foreground/10 text-foreground/50">{modalValue.type.replace("_", " ")}</Badge>
                                    <ExpiryLabel item={modalValue} />
                                    <ConfidenceLabel item={modalValue} />
                                    {/* Risk Level Badge in Modal */}
                                    {(() => {
                                      const riskLevel = (modalValue.risk_level || "unknown") as RiskLevel;
                                      const config = RISK_CONFIG[riskLevel];
                                      const RiskIcon = config.icon;
                                      return (
                                        <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md border ${config.borderColor} ${config.color} ${config.bgColor}`}>
                                          <RiskIcon className="h-3 w-3" />
                                          {config.label}
                                        </span>
                                      );
                                    })()}
                                </div>
                            </div>
                        </div>
                        <div className="text-right">
                            <div className="text-3xl font-mono font-medium tabular-nums text-foreground">{formatCents(itemCents(modalValue))}</div>
                            <div className="text-xs text-foreground/55 font-mono">ESTIMATED VALUE</div>
                        </div>
                    </div>
                  </DialogHeader>
              </div>

              {/* Risk Warning Alert */}
              {(modalValue.risk_level === "high_risk" || modalValue.risk_level === "caution") && (
                <div className={`mx-6 p-4 rounded-xl border ${
                  modalValue.risk_level === "high_risk" 
                    ? "bg-red-500/10 border-red-500/30" 
                    : "bg-amber-500/10 border-amber-500/30"
                }`}>
                  <div className="flex items-start gap-3">
                    {modalValue.risk_level === "high_risk" ? (
                      <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-5 w-5 text-amber-700 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                    )}
                    <div>
                      <h4 className={`text-sm font-semibold mb-1 ${
                        modalValue.risk_level === "high_risk" ? "text-red-600 dark:text-red-400" : "text-amber-700 dark:text-amber-400"
                      }`}>
                        {modalValue.risk_level === "high_risk" 
                          ? "⚠️ High Risk - Do Not Use" 
                          : "⚠️ Proceed with Caution"}
                      </h4>
                      <p className="text-sm text-foreground/70">
                        {modalValue.warning_message || (
                          modalValue.risk_level === "high_risk"
                            ? "This value has been flagged as potentially harmful. It may be fraudulent, phishing-related, or from an untrusted source. We strongly recommend not using this code or link."
                            : "This value has not been fully verified. Please verify the source before redeeming. Check that the sender email matches the official service."
                        )}
                      </p>
                      {modalValue.risk_level === "high_risk" && (
                        <div className="mt-3 p-2 bg-red-500/10 rounded-lg border border-red-500/20">
                          <p className="text-xs text-red-700 dark:text-red-300">
                            <strong>Safety Tips:</strong> Do not click links from unknown senders. Never share personal information. Report suspicious emails to the service provider.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="px-6 py-6 space-y-8">
                 {/* Email Info Section */}
                 <div>
                     <div className="grid grid-cols-[80px_1fr] gap-x-4 gap-y-2 items-center text-sm">
                        <span className="text-foreground/55 font-medium text-xs">Subject</span>
                        <div className="text-foreground/90 truncate min-w-0">
                          {modalValue.locked ? <Hidden placeholder="Your order confirmation" /> : modalValue.email_subject || "No subject"}
                        </div>
                        
                        <span className="text-foreground/55 font-medium text-xs">Sender</span>
                        <div className="text-foreground/90 truncate min-w-0">
                          {modalValue.locked ? <Hidden placeholder="rewards@merchant.com" /> : modalValue.email_from || "Unknown"}
                        </div>

                         <span className="text-foreground/55 font-medium text-xs">Received</span>
                         <span className="text-foreground/90">{formatDay(modalValue.email_date) ?? "Unknown"}</span>
                     </div>
                 </div>

                 {/* Snippet / Data */}
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                     <div className="space-y-4">
                        <h4 className="text-xs text-foreground/55 font-medium">Secure Data</h4>
                        
                        {/* High-risk items: block access to codes */}
                        {modalValue.risk_level === "high_risk" ? (
                          <div className="p-4 rounded-lg bg-red-500/5 border border-red-500/20">
                            <div className="flex items-center gap-2 text-red-600 dark:text-red-400 mb-2">
                              <ShieldAlert className="h-4 w-4" />
                              <span className="text-sm font-medium">Access Blocked</span>
                            </div>
                            <p className="text-xs text-foreground/50">
                              For your safety, codes and links from high-risk sources are hidden. 
                              If you believe this is a mistake, please verify with the original sender.
                            </p>
                          </div>
                        ) : modalValue.locked && modalValue.has_secret ? (
                          <div className="p-4 rounded-lg bg-amber-500/5 border border-amber-500/20 space-y-3">
                            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                              <Lock className="h-4 w-4" />
                              <span className="text-sm font-medium">Code &amp; redemption link locked</span>
                            </div>
                            <p className="text-xs text-foreground/60">
                              We found the code for this {formatCents(itemCents(modalValue))} {modalValue.type.replace("_", " ")}. Unlock it — and every other item we found — to redeem it.
                            </p>
                            <Button
                              size="sm"
                              onClick={() => { setModalValue(null); openPaywall("value"); }}
                              className="bg-primary text-primary-foreground hover:bg-primary/90"
                            >
                              Unlock code
                            </Button>
                          </div>
                        ) : (
                        <div className="space-y-4">
                           {modalValue.code && (
                              <div>
                                 <div className="text-xs text-foreground/55 mb-1.5">Code</div>
                                 <SecretValue value={modalValue.code} />
                              </div>
                           )}

                           {modalValue.pin && (
                              <div>
                                 <div className="text-xs text-foreground/55 mb-1.5">PIN</div>
                                 <SecretValue value={modalValue.pin} />
                              </div>
                           )}

                           {modalValue.redemption_url && (
                              <div>
                                 <div className="text-xs text-foreground/55 mb-1.5">Link</div>
                                 <a href={modalValue.redemption_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors break-all">
                                    Redemption URL <ExternalLink className="h-3 w-3 opacity-50" />
                                 </a>
                              </div>
                           )}

                           {!modalValue.code && !modalValue.pin && !modalValue.redemption_url && (
                              <div className="text-foreground/30 text-sm italic">No codes extracted.</div>
                           )}
                        </div>
                        )}
                     </div>

                     <div className="space-y-4">
                        <h4 className="text-xs text-foreground/55 font-medium">Context</h4>
                         <div className="text-sm text-foreground/60 leading-relaxed italic border-l-2 border-foreground/10 pl-4 py-1">
                            {modalValue.email_body_snippet ? (
                               <>
                                 &quot;{modalValue.email_body_snippet}&quot;
                               </>
                            ) : (
                               <span className="text-foreground/30">No snippet available.</span>
                            )}
                        </div>
                     </div>
                 </div>
              </div>

                 {/* Timestamps */}
                 <div className="px-6 pb-6">
                    <div className="flex items-center justify-between text-[10px] text-foreground/30 font-mono pt-4 border-t border-foreground/10">
                        <div>Found in scan on {formatDay(modalValue.detected_at) ?? "-"}</div>
                        <div>ID: {modalValue.id.slice(0, 8)}</div>
                    </div>
                 </div>
              
               <div className="p-6 bg-card border-t border-foreground/10 flex justify-end gap-3">
                   <DialogClose asChild>
                       <Button variant="ghost" className="text-foreground/60 hover:text-foreground hover:bg-foreground/10">Close</Button>
                   </DialogClose>
                   {modalValue.risk_level === "high_risk" ? (
                     <Button 
                       className="bg-red-600/50 text-foreground/50 cursor-not-allowed" 
                       disabled
                       title="Cannot mark high-risk items as recovered for your safety"
                     >
                       <ShieldAlert className="h-4 w-4 mr-2" />
                       Blocked for Safety
                     </Button>
                   ) : (
                     <Button className="bg-primary hover:bg-primary/90 text-primary-foreground" 
                       disabled={individualRecoveryMutation.isPending}
                       onClick={() => modalValue && markAsRecovered(modalValue.id)}>
                         {individualRecoveryMutation.isPending ? "Processing..." : "Mark as Recovered"}
                     </Button>
                   )}
               </div>
               </>
             )}
          </DialogContent>
        </Dialog>
      </div>
      </div>
    </main>
  );
}

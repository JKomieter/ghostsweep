"use client";
import { openExternalUrl } from "@/utils/external-url";
import { useState } from "react";
import Link from "next/link";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import Input from "@/components/ui/input";
import ServiceLogo from "@/components/service-logo";
import { toast } from "sonner";
import {
  ExternalLink,
  CheckCircle2,
  Check,
  Mail,
  Zap,
  Trash2,
  Search,
  X,
  Inbox,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
} from "lucide-react";
import { PageShell, PageHeader, Panel, Pill, EmptyState } from "@/components/app/surface";
import { UpgradeTrigger, usePaywall, UpgradeRequiredError, throwIfUpgradeRequired } from "../_components/upgrade_paywall";

type Newsletter = {
  id: string;
  service_id: string;
  name: string;
  unsubscribe_url: string | null;
  unsubscribe_method: "url" | "email" | "manual" | null;
  /** RFC 8058 one-click: the app unsubscribes without opening the sender's page */
  one_click?: boolean;
  newsletter_frequency?: "daily" | "multiple_weekly" | "weekly" | "biweekly" | "monthly" | "unknown" | null;
  status: "active" | "unsubscribed" | null;
  email_count: number;
  first_seen?: string;
  last_seen?: string;
  /** What the API actually sends for the last email */
  last_seen_at?: string | null;
  from_address?: string;
};

type SkippedSender = { id: string; name: string | null; reason: string };

/** " Skipped 2 important senders: Chase (Bank or financial), USPS (Shipping or postal)." */
function skippedText(skipped?: SkippedSender[]): string {
  if (!skipped?.length) return "";
  return ` Skipped ${skipped.length} important sender${skipped.length === 1 ? "" : "s"}: ${skipped.map((s) => `${s.name ?? "Unknown"} (${s.reason})`).join(", ")}.`;
}

function reportSkipped(skipped?: SkippedSender[]) {
  const text = skippedText(skipped);
  if (text) toast.warning("Some senders were left alone", { description: text.trim(), duration: 12000 });
}

type NewslettersQueryResult = {
  plan: string;
  blurred: boolean;
  previewOnly: boolean;
  previewCount: number | null;
  totalCount: number;
  activeCount: number;
  unsubscribedCount: number;
  emailsPerMonth: number;
  /** Banks, government, healthcare, shipping... kept off this page (they're on Accounts) */
  importantHiddenCount?: number;
  importantHidden?: { name: string | null; reason: string }[];
  frequencyBreakdown: {
    daily: number;
    weekly: number;
    monthly: number;
    unknown: number;
  };
  newsletters: Newsletter[];
};

type FrequencyKey = "all" | "daily" | "weekly" | "monthly" | "unknown";

const FREQUENCY_FILTERS: { key: FrequencyKey; label: string }[] = [
  { key: "all", label: "Any frequency" },
  { key: "daily", label: "Daily" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
  { key: "unknown", label: "Unknown" },
];

const SORTS = [
  { key: "frequency", label: "Most frequent" },
  { key: "emails", label: "Most emails" },
  { key: "recent", label: "Recently received" },
  { key: "alphabetical", label: "A to Z" },
];

const PAGE_SIZE = 25;

/**
 * Which frequency bucket a sender falls in. Uses the stored frequency when there is one,
 * otherwise the same 90-day thresholds the API uses for its frequency breakdown.
 */
function frequencyOf(n: Newsletter): Exclude<FrequencyKey, "all"> {
  switch (n.newsletter_frequency) {
    case "daily":
      return "daily";
    case "multiple_weekly":
    case "weekly":
    case "biweekly":
      return "weekly";
    case "monthly":
      return "monthly";
  }
  const count = n.email_count || 0;
  if (count >= 60) return "daily";
  if (count >= 10) return "weekly";
  if (count > 0) return "monthly";
  return "unknown";
}

const FREQUENCY_LABEL: Record<Exclude<FrequencyKey, "all">, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  unknown: "Unknown",
};

function getTimeSince(dateString: string) {
  const date = new Date(dateString);
  const now = new Date();
  const diffInMs = now.getTime() - date.getTime();
  const diffInDays = Math.floor(diffInMs / (1000 * 60 * 60 * 24));

  if (diffInDays === 0) return "today";
  if (diffInDays === 1) return "yesterday";
  if (diffInDays < 7) return `${diffInDays} days ago`;
  if (diffInDays < 30) return `${Math.floor(diffInDays / 7)} weeks ago`;
  return `${Math.floor(diffInDays / 30)} months ago`;
}

export default function NewslettersPage() {
  const { openPaywall } = usePaywall();
  const [tab, setTab] = useState("active");
  const [frequencyFilter, setFrequencyFilter] = useState<FrequencyKey>("all");
  const [sort, setSort] = useState("frequency");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [modalNewsletter, setModalNewsletter] = useState<Newsletter | null>(null);
  const [batchUnsubscribing, setBatchUnsubscribing] = useState(false);
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false);
  const [showNukeModal, setShowNukeModal] = useState(false);
  const [nukeInProgress, setNukeInProgress] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // A new view starts on page 1 with nothing selected, so bulk actions only act on what's in view
  const viewKey = `${tab}|${frequencyFilter}|${sort}|${search.trim().toLowerCase()}`;
  const [lastViewKey, setLastViewKey] = useState(viewKey);
  if (viewKey !== lastViewKey) {
    setLastViewKey(viewKey);
    setPage(1);
    setSelected([]);
  }

  const queryClient = useQueryClient();

  // Fetch plan for trial eligibility
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { data: planData } = useQuery<{ current_plan: string }>({
    queryKey: ["plan"],
    queryFn: async () => {
      const res = await fetch("/api/plan");
      if (!res.ok) throw new Error("Failed to fetch plan");
      return res.json();
    },
  });

  // Fetch newsletters data
  const {
    data,
    isLoading: loading,
    isFetching,
    error,
  } = useQuery<NewslettersQueryResult, Error>({
    queryKey: ["newsletters", tab, frequencyFilter, sort],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (tab !== "active") params.set("status", tab);
      if (frequencyFilter !== "all") params.set("frequency", frequencyFilter);
      if (sort) params.set("sort", sort);
      const res = await fetch(`/api/dashboard/newsletters?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load newsletters data.");
      return res.json();
    },
  });

  // The API returns every row for the tab, so frequency, search and paging happen here
  const query = search.trim().toLowerCase();
  const allRows = data?.newsletters || [];
  const visibleRows = allRows.filter(
    (n) =>
      (frequencyFilter === "all" || frequencyOf(n) === frequencyFilter) &&
      (!query || (n.name || "").toLowerCase().includes(query))
  );
  const pageCount = Math.max(1, Math.ceil(visibleRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = visibleRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const firstShown = visibleRows.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastShown = (currentPage - 1) * PAGE_SIZE + pageRows.length;

  // Bulk select
  const toggleSelect = (id: string) => setSelected((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]));
  const pageSelectedCount = pageRows.filter((n) => selected.includes(n.id)).length;
  const allOnPage = pageRows.length > 0 && pageSelectedCount === pageRows.length;
  const toggleAllOnPage = (on: boolean) =>
    setSelected((sel) => {
      const ids = new Set(sel);
      for (const n of pageRows) {
        if (on) ids.add(n.id);
        else ids.delete(n.id);
      }
      return [...ids];
    });
  const selectAll = () => setSelected(visibleRows.map((n) => n.id));
  const clearSelected = () => setSelected([]);

  // Update newsletter status mutation
  const updateStatusMutation = useMutation({
    mutationFn: async ({ ids, status }: { ids: string[]; status: string }) => {
      const res = await fetch("/api/dashboard/newsletters", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, status }),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to update newsletters");
      }

      return res.json();
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["newsletters"] });
      setSelected([]);
      setModalNewsletter(null);
      reportSkipped(result?.skipped);
    },
    onError: (error: Error) => {
      console.error("Error updating newsletters:", error);
      toast.error("Couldn't update that newsletter. Please try again.");
    },
  });

  const markAsUnsubscribed = (id: string) => {
    updateStatusMutation.mutate({ ids: [id], status: "unsubscribed" });
  };

  const hardDeleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/dashboard/newsletters?id=${id}`, { method: "DELETE" });
      throwIfUpgradeRequired(res);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to delete");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["newsletters"] });
      setConfirmDeleteId(null);
    },
    onError: (err: Error) => {
      setConfirmDeleteId(null);
      if (err instanceof UpgradeRequiredError) return openPaywall("generic");
      toast.error(err.message);
    },
  });

  // One-click unsubscribe (RFC 8058), sent by the server. If the sender refuses,
  // its page is opened instead.
  const oneClickMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await fetch("/api/dashboard/newsletters/nuke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      throwIfUpgradeRequired(res);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to unsubscribe");
      }
      return res.json() as Promise<{ urlsToOpen?: { url: string }[]; oneClickUnsubscribed?: { id: string }[]; skipped?: SkippedSender[] }>;
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["newsletters"] });
      setSelected([]);
      (result.urlsToOpen || []).forEach((item) => openExternalUrl(item.url));
      reportSkipped(result.skipped);
    },
    onError: (err: Error) => {
      if (err instanceof UpgradeRequiredError) return openPaywall("generic");
      toast.error(err.message);
    },
  });

  // Bulk Nuke mutation - unsubscribe from every selected sender at once
  const bulkNukeMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await fetch("/api/dashboard/newsletters/nuke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to nuke newsletters");
      }

      return res.json();
    },
    onSuccess: async (result) => {
      queryClient.invalidateQueries({ queryKey: ["newsletters"] });
      setSelected([]);
      setShowNukeModal(false);

      // Open unsubscribe URLs in batches
      const urlsToOpen = result.urlsToOpen || [];
      if (urlsToOpen.length > 0) {
        const batchSize = 5;
        for (let i = 0; i < urlsToOpen.length; i += batchSize) {
          const batch = urlsToOpen.slice(i, i + batchSize);
          batch.forEach((item: { url: string }) => {
            openExternalUrl(item.url);
          });
          // Wait 1.5 seconds before next batch to avoid popup blockers
          if (i + batchSize < urlsToOpen.length) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
          }
        }
      }

      setNukeInProgress(false);
      const oneClick = result.oneClickUnsubscribed?.length || 0;
      const count = result.unsubscribedCount || 0;
      toast.success(`Unsubscribed from ${count} sender${count === 1 ? "" : "s"}`, {
        description: `${oneClick ? `${oneClick} done for you in one click. ` : ""}${urlsToOpen.length} unsubscribe page${urlsToOpen.length === 1 ? "" : "s"} opened. Click unsubscribe on each tab.`,
        duration: 10000,
      });
      reportSkipped(result.skipped);
    },
    onError: (error: Error) => {
      console.error("Error nuking newsletters:", error);
      setNukeInProgress(false);
      toast.error("Couldn't nuke those newsletters. Please try again.");
    },
  });

  const executeNuke = async () => {
    if (!selected.length) return;
    setNukeInProgress(true);
    bulkNukeMutation.mutate(selected);
  };

  // UI helpers
  const isPro = data?.plan === "pro";
  const blurred = data?.blurred;
  const previewOnly = data?.previewOnly;
  const previewCount = data?.previewCount || 0;
  const activeCount = data?.activeCount || 0;
  const unsubscribedCount = data?.unsubscribedCount || 0;
  const emailsPerMonth = data?.emailsPerMonth || 0;
  const frequencyBreakdown = data?.frequencyBreakdown || { daily: 0, weekly: 0, monthly: 0, unknown: 0 };
  const importantHiddenCount = data?.importantHiddenCount ?? 0;

  const timeSavings = Math.round(emailsPerMonth / 170); // Assume 170 emails = 1 hour

  // Stats for the selected newsletters (bulk actions)
  const selectedNewsletters = allRows.filter((n) => selected.includes(n.id));
  const selectedMonthlyEmails = selectedNewsletters.reduce((sum, n) => sum + Math.round((n.email_count || 0) / 3), 0); // Estimate monthly based on 90-day count
  const selectedOneClick = selectedNewsletters.filter((n) => n.one_click && n.unsubscribe_url && !data?.blurred).length;
  const selectedWithPage = selectedNewsletters.filter((n) => n.unsubscribe_url).length;

  const batchUnsubscribe = async () => {
    if (!selected.length) return;
    setConfirmBatchOpen(false);
    setBatchUnsubscribing(true);

    // One-click senders are unsubscribed by the server; it returns any it couldn't do
    // (paid plans; the server opens nothing, so pages it couldn't do come back to open)
    const oneClickIds = new Set(selectedNewsletters.filter((n) => n.one_click && n.unsubscribe_url && !data?.blurred).map((n) => n.id));
    let oneClickDone = 0;
    if (oneClickIds.size > 0) {
      try {
        const result = await oneClickMutation.mutateAsync([...oneClickIds]);
        oneClickDone = result.oneClickUnsubscribed?.length || 0;
      } catch {
        oneClickIds.clear(); // open their pages below instead
      }
    }

    // Open tabs in batches of 10 with 2-second delays
    const newsletters = selectedNewsletters.filter((n) => n.unsubscribe_url && !oneClickIds.has(n.id));
    const batchSize = 10;

    for (let i = 0; i < newsletters.length; i += batchSize) {
      const batch = newsletters.slice(i, i + batchSize);
      batch.forEach((newsletter) => {
        if (newsletter.unsubscribe_url) {
          openExternalUrl(newsletter.unsubscribe_url);
        }
      });

      // Wait 2 seconds before next batch
      if (i + batchSize < newsletters.length) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }

    setBatchUnsubscribing(false);

    toast.success(`Opened ${newsletters.length} unsubscribe page${newsletters.length === 1 ? "" : "s"}`, {
      description: `${oneClickDone ? `Unsubscribed from ${oneClickDone} for you. ` : ""}Click "Unsubscribe" on each tab, then come back here.`,
      duration: 10000,
    });
  };

  const summary = loading
    ? "Every newsletter and promo sender in your inbox, in one place."
    : activeCount === 0
      ? "No active newsletters. Your inbox is clear."
      : `${activeCount} active ${activeCount === 1 ? "subscription" : "subscriptions"}, sending about ${emailsPerMonth} emails a month.`;

  const filtering = frequencyFilter !== "all" || query.length > 0;
  const locked = !!(blurred && !isPro);

  const stats = [
    { label: "Subscriptions", value: activeCount, hint: "Active senders" },
    { label: "Monthly volume", value: `~${emailsPerMonth}`, hint: "Emails a month" },
    { label: "Time to win back", value: `${timeSavings}h`, hint: "Of reading a month" },
  ];

  const frequencyTiles: { key: Exclude<FrequencyKey, "all">; value: number }[] = [
    { key: "daily", value: frequencyBreakdown.daily },
    { key: "weekly", value: frequencyBreakdown.weekly },
    { key: "monthly", value: frequencyBreakdown.monthly },
    { key: "unknown", value: frequencyBreakdown.unknown },
  ];

  const empty = filtering
    ? { title: "No matches", body: "Try another name or frequency." }
    : tab === "active"
      ? { title: "No newsletters found", body: "Your inbox is clean." }
      : { title: "No unsubscribed newsletters yet", body: "Senders you unsubscribe from show up here." };

  return (
    <PageShell>
      <PageHeader title="Newsletters" description={summary} />

      {/* Overview: totals, then frequency counts that double as the frequency filter */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="grid grid-cols-1 gap-px bg-border sm:grid-cols-3">
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col gap-5 bg-card p-5 sm:p-6">
              <span className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">{s.label}</span>
              <span className="space-y-1">
                {loading ? (
                  <Skeleton className="h-9 w-20" />
                ) : (
                  <span className="block text-3xl font-semibold tracking-tight tabular-nums text-foreground">{s.value}</span>
                )}
                <span className="block text-xs text-foreground/50">{s.hint}</span>
              </span>
            </div>
          ))}
        </div>
        <div className="border-t border-border">
          <p className="px-5 pt-4 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50 sm:px-6">By frequency</p>
          <div className="mt-3 grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-4">
            {frequencyTiles.map((f) => {
              const isActive = frequencyFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFrequencyFilter(isActive ? "all" : f.key)}
                  aria-pressed={isActive}
                  className={[
                    "relative flex items-baseline justify-between gap-3 px-5 py-4 text-left transition-colors sm:px-6",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    isActive ? "bg-muted/60" : "bg-card hover:bg-muted/30",
                  ].join(" ")}
                >
                  {isActive && <span className="absolute inset-x-5 top-0 h-0.5 bg-foreground sm:inset-x-6" aria-hidden />}
                  <span className="text-sm text-foreground/65">{FREQUENCY_LABEL[f.key]}</span>
                  {loading ? (
                    <Skeleton className="h-6 w-8" />
                  ) : (
                    <span className="text-xl font-semibold tracking-tight tabular-nums text-foreground">{f.value}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Important senders we never list here, so nobody unsubscribes from their bank by accident */}
      {!loading && importantHiddenCount > 0 && (
        <div className="flex gap-3 rounded-xl border border-border bg-card px-5 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:px-6">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0 space-y-1 text-sm">
            <p className="font-medium text-foreground">
              {importantHiddenCount} important sender{importantHiddenCount === 1 ? " is" : "s are"} protected
            </p>
            <p className="text-foreground/60">
              Banks, government, healthcare, shipping, utilities, schools and email providers {importantHiddenCount === 1 ? "isn't" : "aren't"} listed here
              and {importantHiddenCount === 1 ? "is" : "are"} never batch-unsubscribed. {importantHiddenCount === 1 ? "It's" : "They're"} on your{" "}
              <Link href="/dashboard/accounts" className="font-medium text-foreground underline-offset-4 hover:underline">
                Accounts page
              </Link>
              .
            </p>
            {(data?.importantHidden?.length ?? 0) > 0 && (
              <p className="text-[13px] text-foreground/50">
                {data!.importantHidden!.slice(0, 8).map((s) => `${s.name ?? "Unknown"} (${s.reason})`).join(", ")}
                {data!.importantHidden!.length > 8 ? `, and ${data!.importantHidden!.length - 8} more` : ""}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="space-y-5">
        {/* Tabs */}
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="rounded-none border-b border-foreground/10 bg-transparent">
            {[
              { key: "active", label: "Active", count: activeCount },
              { key: "unsubscribed", label: "Unsubscribed", count: unsubscribedCount },
            ].map((t) => (
              <TabsTrigger
                key={t.key}
                value={t.key}
                className="gap-2 rounded-none text-foreground/60 data-[state=active]:border-b-2 data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground"
              >
                {t.label}
                <span className="tabular-nums text-foreground/45">{t.count}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {/* Toolbar */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40" />
            <Input id="newsletter-search" placeholder="Search senders" className="h-10 bg-card pl-9" value={search} onChange={setSearch} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={frequencyFilter} onValueChange={(v) => setFrequencyFilter(v as FrequencyKey)}>
              <SelectTrigger className="h-10 w-auto min-w-[150px] bg-card text-sm" aria-label="Frequency">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FREQUENCY_FILTERS.map((f) => (
                  <SelectItem key={f.key} value={f.key}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger className="h-10 w-auto min-w-[170px] bg-card text-sm" aria-label="Sort">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORTS.map((s) => (
                  <SelectItem key={s.key} value={s.key}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* List */}
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <header className="flex items-center gap-4 border-b border-border px-4 py-3 sm:px-5">
            {tab === "active" && (
              <Checkbox
                checked={allOnPage ? true : pageSelectedCount > 0 ? "indeterminate" : false}
                onCheckedChange={(v) => toggleAllOnPage(!!v)}
                aria-label="Select all on this page"
                disabled={pageRows.length === 0 || locked}
              />
            )}
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
              <h2 className="truncate text-sm font-semibold text-foreground">{tab === "active" ? "Active newsletters" : "Unsubscribed"}</h2>
              {!loading && <span className="text-sm tabular-nums text-foreground/45">{visibleRows.length}</span>}
              {filtering && (
                <button
                  type="button"
                  className="ml-1 inline-flex items-center gap-1 text-xs text-foreground/50 hover:text-foreground"
                  onClick={() => {
                    setFrequencyFilter("all");
                    setSearch("");
                  }}
                >
                  <X className="h-3 w-3" />
                  Clear filters
                </button>
              )}
              {tab === "active" && allOnPage && pageCount > 1 && selected.length < visibleRows.length && (
                <button type="button" className="ml-1 text-xs font-medium text-primary hover:underline" onClick={selectAll}>
                  Select all {visibleRows.length}
                </button>
              )}
            </div>
            {isFetching && !loading && <Spinner className="h-4 w-4 text-foreground/40" />}
          </header>

          {/* How bulk unsubscribe works */}
          {tab === "active" && !loading && pageRows.length > 0 && (
            <p className="border-b border-border bg-muted/30 px-4 py-2.5 text-[13px] text-foreground/55 sm:px-5">
              Senders with One-click unsubscribe are unsubscribed for you, right here. For the rest we open the unsubscribe page in a new tab, and you click the final
              &ldquo;Unsubscribe&rdquo; button there.
            </p>
          )}

          {error ? (
            <EmptyState
              icon={<AlertCircle className="h-5 w-5" />}
              title="Couldn't load your newsletters"
              body={typeof error === "string" ? error : error?.message}
            />
          ) : loading ? (
            <ul className="divide-y divide-border" aria-label="Loading newsletters">
              {Array.from({ length: 6 }).map((_, i) => (
                <li key={i} className="flex items-center gap-4 px-4 py-4 sm:px-5">
                  <Skeleton className="h-4 w-4" />
                  <Skeleton className="h-10 w-10 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-64 max-w-full" />
                  </div>
                  <Skeleton className="hidden h-8 w-28 sm:block" />
                </li>
              ))}
            </ul>
          ) : pageRows.length === 0 ? (
            <EmptyState icon={filtering ? <Search className="h-5 w-5" /> : <Inbox className="h-5 w-5" />} title={empty.title} body={empty.body} />
          ) : (
            <ul className={`divide-y divide-border transition-opacity ${isFetching ? "opacity-60" : ""}`}>
              {pageRows.map((newsletter) => {
                const isSelected = selected.includes(newsletter.id);
                const frequency = frequencyOf(newsletter);
                const lastSeen = newsletter.last_seen ?? newsletter.last_seen_at;
                const oneClick = !!(newsletter.unsubscribe_url && newsletter.one_click && !data?.blurred);
                const markingThis = updateStatusMutation.isPending && updateStatusMutation.variables?.ids.includes(newsletter.id);
                return (
                  <li
                    key={newsletter.id}
                    className={`group flex items-start gap-4 px-4 py-4 transition-colors sm:items-center sm:px-5 ${
                      isSelected ? "bg-primary/[0.04]" : "hover:bg-foreground/[0.02]"
                    }`}
                  >
                    {tab === "active" && (
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => toggleSelect(newsletter.id)}
                        aria-label={`Select ${newsletter.name}`}
                        className="mt-3 sm:mt-0"
                        disabled={locked}
                      />
                    )}

                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-background">
                      <ServiceLogo name={newsletter.name} initials={1} fallbackClassName="text-sm font-semibold text-foreground/55" />
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="truncate text-[15px] font-medium text-foreground">{newsletter.name}</span>
                          {frequency !== "unknown" && (
                            <Pill tone={frequency === "daily" ? "warning" : "neutral"} className="px-2 text-[11px]">
                              {FREQUENCY_LABEL[frequency]}
                            </Pill>
                          )}
                        </div>
                        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] text-foreground/50">
                          <span className="tabular-nums">{newsletter.email_count || 0} emails in the last 90 days</span>
                          {lastSeen && (
                            <>
                              <span aria-hidden>·</span>
                              <span>Last {getTimeSince(lastSeen)}</span>
                            </>
                          )}
                          {tab === "active" && !newsletter.unsubscribe_url && newsletter.unsubscribe_method === "manual" && (
                            <>
                              <span aria-hidden>·</span>
                              <span className="text-amber-700 dark:text-amber-400">No unsubscribe link found</span>
                            </>
                          )}
                          {tab === "active" && newsletter.unsubscribe_method === "email" && (
                            <>
                              <span aria-hidden>·</span>
                              <span>Email to unsubscribe</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Actions */}
                      {tab === "active" ? (
                        <div className="flex shrink-0 flex-wrap items-center gap-1">
                          {oneClick ? (
                            <Button
                              size="sm"
                              className="h-8 gap-1.5 whitespace-nowrap"
                              onClick={() => oneClickMutation.mutate([newsletter.id])}
                              disabled={oneClickMutation.isPending}
                              title="Unsubscribes right here, no page to open"
                            >
                              {oneClickMutation.isPending && oneClickMutation.variables?.includes(newsletter.id) ? (
                                <Spinner className="h-3.5 w-3.5" />
                              ) : (
                                <Zap className="h-3.5 w-3.5" />
                              )}
                              One-click unsubscribe
                            </Button>
                          ) : newsletter.unsubscribe_url ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 gap-1.5 whitespace-nowrap bg-card"
                              onClick={() => openExternalUrl(newsletter.unsubscribe_url)}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Unsubscribe
                            </Button>
                          ) : newsletter.unsubscribe_method === "email" ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 gap-1.5 whitespace-nowrap bg-card"
                              onClick={() =>
                                window.open(`mailto:unsubscribe@${newsletter?.from_address?.split("@")[1] || "newsletter.com"}?subject=Unsubscribe`, "_blank")
                              }
                            >
                              <Mail className="h-3.5 w-3.5" />
                              Email to unsubscribe
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 whitespace-nowrap bg-card"
                              onClick={() => setModalNewsletter(newsletter)}
                            >
                              How to unsubscribe
                            </Button>
                          )}

                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1.5 whitespace-nowrap px-2 text-foreground/60 hover:text-foreground"
                            onClick={() => markAsUnsubscribed(newsletter.id)}
                            disabled={updateStatusMutation.isPending || locked}
                            title="Mark as unsubscribed"
                            aria-label="Mark as unsubscribed"
                          >
                            {markingThis ? <Spinner className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                            <span className="xl:inline sm:hidden">{markingThis ? "Updating..." : "Mark unsubscribed"}</span>
                          </Button>

                          {confirmDeleteId === newsletter.id ? (
                            <Button
                              size="sm"
                              className="h-8 gap-1 border border-red-500/40 bg-red-500/10 px-2 text-xs text-red-700 hover:bg-red-500/20 dark:text-red-400"
                              onClick={() => hardDeleteMutation.mutate(newsletter.id)}
                              disabled={hardDeleteMutation.isPending}
                              onBlur={() => !hardDeleteMutation.isPending && setConfirmDeleteId(null)}
                              autoFocus
                            >
                              {hardDeleteMutation.isPending ? <Spinner className="h-3.5 w-3.5" /> : "Delete?"}
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-foreground/35 hover:bg-red-500/5 hover:text-red-600 dark:hover:text-red-400"
                              onClick={() => setConfirmDeleteId(newsletter.id)}
                              title="Permanently remove this newsletter"
                              aria-label="Permanently remove this newsletter"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      ) : (
                        <Pill tone="success" icon={<Check className="h-3 w-3" />} className="self-start sm:self-auto">
                          Unsubscribed
                        </Pill>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Pagination */}
          {!loading && !error && visibleRows.length > 0 && (
            <footer className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-5">
              <p className="text-sm tabular-nums text-foreground/55">
                {firstShown}–{lastShown} <span className="text-foreground/40">of</span> {visibleRows.length}
              </p>
              {pageCount > 1 && (
                <nav className="flex items-center gap-1" aria-label="Pages">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1 px-2"
                    onClick={() => {
                      setPage(currentPage - 1);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    disabled={currentPage <= 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span className="hidden sm:inline">Previous</span>
                  </Button>
                  <span className="px-2 text-sm tabular-nums text-foreground/60">
                    {currentPage} / {pageCount}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1 px-2"
                    onClick={() => {
                      setPage(currentPage + 1);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    disabled={currentPage >= pageCount}
                  >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </nav>
              )}
            </footer>
          )}
        </section>

        {/* Free tier teaser */}
        {previewOnly && data?.newsletters && data.newsletters.length > 0 && data.activeCount > previewCount && (
          <Panel className="text-center">
            <div className="px-2 py-4">
              <h3 className="text-xl font-semibold tracking-tight text-foreground">There&apos;s more in your inbox</h3>
              <p className="mx-auto mt-2 max-w-md text-foreground/60">
                You have <span className="font-semibold text-foreground tabular-nums">{data.activeCount} newsletters</span> sending about{" "}
                <span className="tabular-nums">{emailsPerMonth}</span> emails a month. We&apos;re showing {previewCount} of them.
              </p>
              <p className="mt-1 text-sm text-foreground/55">Upgrade to unsubscribe in bulk and reclaim your inbox.</p>
              <UpgradeTrigger
                reason="generic"
                className="mt-6 inline-flex items-center justify-center rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
              >
                Upgrade to Pro
              </UpgradeTrigger>
            </div>
          </Panel>
        )}
      </div>

      {/* Bulk actions: floats at the bottom while anything is selected */}
      {tab === "active" && selected.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
          <div
            role="toolbar"
            aria-label="Selected newsletters"
            className="pointer-events-auto flex max-w-full items-center gap-2 overflow-x-auto rounded-xl border border-border bg-popover/95 p-2 pl-4 shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop-blur supports-[backdrop-filter]:bg-popover/80"
          >
            <span className="whitespace-nowrap text-sm font-medium tabular-nums text-foreground">{selected.length} selected</span>
            <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden />
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5 whitespace-nowrap"
              onClick={() => setConfirmBatchOpen(true)}
              disabled={batchUnsubscribing || updateStatusMutation.isPending || locked}
            >
              {batchUnsubscribing ? (
                <>
                  <Spinner className="h-4 w-4" />
                  Opening pages...
                </>
              ) : (
                <>
                  <ExternalLink className="h-4 w-4" />
                  Unsubscribe
                </>
              )}
            </Button>
            {/* NUKE THE NOISE - Pro Only */}
            <Button
              size="sm"
              className="gap-1.5 whitespace-nowrap"
              onClick={() => (isPro ? setShowNukeModal(true) : openPaywall("generic"))}
              disabled={batchUnsubscribing || nukeInProgress}
            >
              <Zap className="h-4 w-4" />
              Nuke the Noise
              {!isPro && <span className="rounded bg-primary-foreground/20 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide">PRO</span>}
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-foreground/50" onClick={clearSelected} aria-label="Clear selection">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Batch unsubscribe confirmation */}
      <AlertDialog open={confirmBatchOpen} onOpenChange={setConfirmBatchOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Unsubscribe from {selected.length} sender{selected.length === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {selectedOneClick > 0 ? `${selectedOneClick} will be unsubscribed for you in one click. ` : ""}
              We&apos;ll open the unsubscribe page for the rest in new tabs. This will save you about {selectedMonthlyEmails} emails a month.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={batchUnsubscribe}>Open unsubscribe pages</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Manual Instructions Modal */}
      <Dialog open={!!modalNewsletter} onOpenChange={(open) => !open && setModalNewsletter(null)}>
        <DialogContent className="max-w-lg gap-0 overflow-hidden p-0">
          {modalNewsletter && (
            <>
              <div className="space-y-5 p-6">
                <DialogHeader>
                  <DialogTitle className="text-xl font-semibold tracking-tight">Unsubscribe from {modalNewsletter.name}</DialogTitle>
                  <DialogDescription>We couldn&apos;t find an unsubscribe link, so this one takes a minute by hand.</DialogDescription>
                </DialogHeader>

                <ol className="divide-y divide-border rounded-lg border border-border">
                  {[
                    `Open any email from ${modalNewsletter.name}`,
                    "Scroll to the bottom of the email",
                    "Look for an \u201cUnsubscribe\u201d link",
                    "Click the link and follow the instructions",
                  ].map((step, i) => (
                    <li key={i} className="flex items-center gap-3 px-4 py-3 text-sm text-foreground/75">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-foreground/[0.05] text-xs font-medium tabular-nums text-foreground/60">
                        {i + 1}
                      </span>
                      {step}
                    </li>
                  ))}
                </ol>

                <p className="text-sm text-foreground/55">
                  <span className="font-medium text-foreground/75">Alternatively,</span> reply to their email with &ldquo;UNSUBSCRIBE&rdquo; in the subject line.
                </p>
              </div>

              <div className="flex justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
                <DialogClose asChild>
                  <Button variant="ghost">Close</Button>
                </DialogClose>
                <Button className="gap-1.5" onClick={() => markAsUnsubscribed(modalNewsletter.id)} disabled={updateStatusMutation.isPending}>
                  {updateStatusMutation.isPending ? <Spinner className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                  {updateStatusMutation.isPending ? "Updating..." : "Mark as unsubscribed"}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* NUKE THE NOISE Modal */}
      <Dialog open={showNukeModal} onOpenChange={(open) => !nukeInProgress && setShowNukeModal(open)}>
        <DialogContent className="max-w-lg gap-0 overflow-hidden p-0">
          <div className="space-y-5 p-6">
            <DialogHeader>
              <DialogTitle className="text-xl font-semibold tracking-tight">Nuke the Noise</DialogTitle>
              <DialogDescription>Unsubscribe from every selected sender at once.</DialogDescription>
            </DialogHeader>

            {/* Impact */}
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border">
              <div className="bg-card p-4">
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Senders</p>
                <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-foreground">{selected.length}</p>
              </div>
              <div className="bg-card p-4">
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Emails a month</p>
                <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-primary">~{selectedMonthlyEmails}</p>
              </div>
            </div>

            {/* What will happen */}
            <div className="space-y-2.5">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">This will</p>
              <ul className="space-y-2 text-sm text-foreground/75">
                {[
                  selectedOneClick > 0 ? `Unsubscribe from ${selectedOneClick} one-click sender${selectedOneClick === 1 ? "" : "s"} for you` : null,
                  `Open ${Math.max(0, selectedWithPage - selectedOneClick)} unsubscribe page${selectedWithPage - selectedOneClick === 1 ? "" : "s"} for you to confirm`,
                  `Mark all ${selected.length} as unsubscribed`,
                  `Save about ${selectedMonthlyEmails} emails a month`,
                ]
                  .filter(Boolean)
                  .map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                      {line}
                    </li>
                  ))}
              </ul>
            </div>

            {/* Selected senders preview */}
            <div className="space-y-2.5">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Senders</p>
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                {selectedNewsletters.slice(0, 8).map((n) => (
                  <Pill key={n.id}>{n.name}</Pill>
                ))}
                {selectedNewsletters.length > 8 && <span className="self-center text-xs text-foreground/55">+{selectedNewsletters.length - 8} more</span>}
              </div>
            </div>

            <p className="text-sm text-foreground/55">Unsubscribe pages open in new tabs. Click &ldquo;Unsubscribe&rdquo; on each one.</p>
          </div>

          <div className="flex justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
            <Button variant="ghost" onClick={() => setShowNukeModal(false)} disabled={nukeInProgress}>
              Cancel
            </Button>
            <Button className="gap-1.5" onClick={executeNuke} disabled={nukeInProgress}>
              {nukeInProgress ? (
                <>
                  <Spinner className="h-4 w-4" />
                  Nuking...
                </>
              ) : (
                <>
                  <Zap className="h-4 w-4" />
                  Nuke {selected.length} sender{selected.length > 1 ? "s" : ""}
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}

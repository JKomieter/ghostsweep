"use client";

import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState, useEffect } from "react";
import { Fingerprint, Activity, ShieldAlert, ChevronRight, CircleHelp } from "lucide-react";
import Link from "next/link";

import RiskRadar from "./risk-radar";
import ShadowCard, { type ShadowProfile } from "./shadow-card";
import SelectorManager from "./selector-manager";
import RemediationQueue from "./remediation-queue";
import ScanButton, { type ScanStatus } from "./scan-button";
import ShadowOnboardingModal from "./shadow-onboarding-modal";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { PageShell, PageHeader, Panel, EmptyState, SectionLabel } from "@/components/app/surface";
import { UpgradeTrigger, usePaywall, UpgradeRequiredError, throwIfUpgradeRequired } from "../../_components/upgrade_paywall";

type ShadowData = {
  profiles: ShadowProfile[];
  totalCount: number;
  hiddenCount: number;
  sensitiveCount: number;
  criticalCount: number;
  securityScore: {
    score: number;
    vulnerability_score: number;
    last_calculated_at: string;
  } | null;
  selectors: {
    id: number;
    selector_type: string;
    selector_value: string;
    last_scanned_at: string | null;
  }[];
  isPremium: boolean;
};

type ShadowScan = {
  id: string;
  status: ScanStatus;
  progress: number;
  found_count: number;
  message: string | null;
  created_at: string;
  completed_at: string | null;
};

const ACTIVE_STATUSES: ScanStatus[] = ["starting", "scanning", "processing"];

export default function IdentityShadowClient() {
  const { openPaywall } = usePaywall();
  const [activeScanId, setActiveScanId] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [showSensitive, setShowSensitive] = useState(false);
  const queryClient = useQueryClient();

  // Derive scanning state from poll data
  const isActiveStatus = (status: ScanStatus) =>
    status !== null && ACTIVE_STATUSES.includes(status);

  const { data, isLoading } = useQuery<ShadowData>({
    queryKey: ["shadow-data", showSensitive],
    queryFn: async () => {
      const res = await fetch(`/api/shadow-profiles${showSensitive ? "?sensitive=1" : ""}`);
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  // Poll for the latest scan status
  const { data: scanData } = useQuery<{ scan: ShadowScan | null }>({
    queryKey: ["shadow-scan", activeScanId],
    queryFn: async () => {
      const res = await fetch("/api/shadow-profiles/scan");
      if (!res.ok) throw new Error("Failed to fetch scan status");
      const result = await res.json();
      const scan = result.scan as ShadowScan | null;

      // Handle terminal states inside the queryFn to avoid setState in effects
      if (scan && !isActiveStatus(scan.status) && activeScanId) {
        if (scan.status === "completed") {
          toast.success("Scan complete", {
            description: "Your list of possible matches is up to date.",
          });
          queryClient.invalidateQueries({ queryKey: ["shadow-data"] });
        } else if (scan.status === "failed") {
          toast.error("Scan failed", {
            description: scan.message || "Something went wrong during the scan.",
          });
        }
        // Clear the scan ID on next tick to stop polling
        setTimeout(() => setActiveScanId(null), 0);
      }

      return result;
    },
    refetchInterval: (query) => {
      const scan = query.state.data?.scan;
      if (scan && isActiveStatus(scan.status)) return 2_500;
      return false;
    },
    enabled: activeScanId !== null,
  });

  const currentScan = scanData?.scan ?? null;
  const isScanning = currentScan !== null && isActiveStatus(currentScan.status);
  const scanProgress = currentScan?.progress ?? 0;
  const scanFoundCount = currentScan?.found_count ?? 0;
  const scanMessage = currentScan?.message ?? null;
  const scanStatus = currentScan?.status ?? null;

  // On mount, check if there's an in-progress scan
  useEffect(() => {
    async function checkExistingScan() {
      try {
        const res = await fetch("/api/shadow-profiles/scan");
        if (!res.ok) return;
        const { scan } = await res.json();
        if (scan && isActiveStatus(scan.status)) {
          setActiveScanId(scan.id);
        }
      } catch {
        // silent
      }
    }
    checkExistingScan();
  }, []);

  const scanMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/shadow-profiles/scan", { method: "POST" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Scan failed");
      }
      return res.json() as Promise<{ scanId: string; status: string }>;
    },
    onSuccess: (data) => {
      setActiveScanId(data.scanId);
      toast.info("Scan initiated", {
        description: "Searching the shadows… this may take a moment.",
      });
    },
    onError: (err: Error) => {
      toast.error("Scan failed", { description: err.message });
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const res = await fetch("/api/shadow-profiles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update status");
      }
      return res.json();
    },
    onSuccess: (_, { status }) => {
      const label = status === "deleted" ? "Marked as deleted" : status === "ignored" ? "Ignored" : "Restored";
      toast.success(label, {
        description: status === "deleted"
          ? "This profile has been marked as deleted."
          : status === "ignored"
          ? "This profile will be hidden from priority view."
          : "This profile is active again.",
      });
      queryClient.invalidateQueries({ queryKey: ["shadow-data"] });
    },
    onError: (err: Error) => {
      toast.error("Update failed", { description: err.message });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/shadow-profiles?id=${id}`, {
        method: "DELETE",
      });
      throwIfUpgradeRequired(res);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to delete");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Permanently removed", {
        description: "This shadow profile has been deleted.",
      });
      queryClient.invalidateQueries({ queryKey: ["shadow-data"] });
    },
    onError: (err: Error) => {
      if (err instanceof UpgradeRequiredError) return openPaywall("generic");
      toast.error("Delete failed", { description: err.message });
    },
  });

  const handleStatusChange = (id: string, status: string) => {
    statusMutation.mutate({ id, status });
  };

  const handleDelete = (id: string) => {
    deleteMutation.mutate(id);
  };

  const profiles = data?.profiles ?? [];
  const selectors = data?.selectors ?? [];
  const isPremium = data?.isPremium ?? false;
  const totalCount = data?.totalCount ?? 0;
  const hiddenCount = data?.hiddenCount ?? 0;
  const criticalCount = data?.criticalCount ?? 0;
  const sensitiveCount = data?.sensitiveCount ?? 0;
  const score = data?.securityScore;

  const { data: planData } = useQuery<{ current_plan: "free" | "buster" | "pro" }>({
    queryKey: ["plan"],
    queryFn: async () => {
      const res = await fetch("/api/plan");
      if (!res.ok) throw new Error("Failed to fetch plan");
      return res.json();
    },
  });
  const scoreTone = !score
    ? "text-foreground/45"
    : score.score >= 70
    ? "text-primary"
    : score.score >= 40
    ? "text-amber-700 dark:text-amber-400"
    : "text-red-600 dark:text-red-400";

  return (
    <PageShell>
      {/* Onboarding guidance modal for first-time visitors */}
      <ShadowOnboardingModal open={guideOpen} onOpenChange={setGuideOpen} />

      <PageHeader
        title="Identity Shadow"
        description="Public profiles that use your usernames. Someone else can have the same username, so check which ones are yours."
        actions={
          <>
            <Button
              variant="outline"
              className="gap-2 bg-card"
              onClick={() => setGuideOpen(true)}
              aria-label="How Identity Shadow works"
            >
              <CircleHelp className="h-4 w-4" />
              How it works
            </Button>
            <ScanButton
              isScanning={isScanning}
              progress={scanProgress}
              status={scanStatus}
              foundCount={scanFoundCount}
              message={scanMessage}
              onScan={() => scanMutation.mutate()}
            />
          </>
        }
      />

      {/* Overview: footprint and score */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2">
          <div className="bg-card p-5 sm:p-6">
            {isLoading ? (
              <div className="space-y-4">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-9 w-16" />
              </div>
            ) : (
              <RiskRadar
                totalCount={totalCount}
                criticalCount={criticalCount}
                isScanning={isScanning}
              />
            )}
          </div>

          {/* Security Score */}
          <div className="flex flex-col justify-between gap-6 bg-card p-5 sm:p-6">
            <span className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">
              Security Score
            </span>
            {isLoading ? (
              <Skeleton className="h-9 w-20" />
            ) : (
              <span className="space-y-1">
                {score ? (
                  <span className={`block text-3xl font-semibold tracking-tight tabular-nums ${scoreTone}`}>
                    {score.score}
                    <span className="text-base font-medium text-foreground/40"> / 100</span>
                  </span>
                ) : (
                  <span className="block text-base font-medium text-foreground/55">Not yet calculated</span>
                )}
                {score?.vulnerability_score != null && (
                  <span className="flex items-center gap-1.5 text-xs text-foreground/50">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Vulnerability: <span className="tabular-nums">{score.vulnerability_score}</span>
                  </span>
                )}
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Shadow Map */}
        <div className="min-w-0 space-y-3">
          <SectionLabel>
            Possible matches · <span className="tabular-nums">{totalCount}</span>
          </SectionLabel>

          {isLoading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-52 rounded-xl" />
              ))}
            </div>
          ) : profiles.length === 0 ? (
            <Panel>
              <EmptyState
                icon={<Fingerprint className="h-5 w-5" />}
                title="No shadow profiles found yet"
                body="Add a username, email or phone number, then run a scan to find accounts tied to you."
              />
            </Panel>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {profiles.map((profile) => (
                <ShadowCard
                  key={profile.id}
                  profile={profile}
                  onStatusChange={handleStatusChange}
                  onDelete={handleDelete}
                />
              ))}

              {/* Blurred teaser cards for hidden profiles */}
              {hiddenCount > 0 &&
                Array.from({ length: Math.min(hiddenCount, 4) }).map(
                  (_, i) => (
                    <div
                      key={`hidden-${i}`}
                      aria-hidden
                      className="relative overflow-hidden rounded-xl border border-border bg-card p-5"
                    >
                      <div className="pointer-events-none select-none space-y-4 blur-[6px]">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-lg bg-foreground/[0.06]" />
                          <div className="space-y-1.5">
                            <div className="h-3 w-24 rounded bg-foreground/[0.08]" />
                            <div className="h-2 w-32 rounded bg-foreground/[0.05]" />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div className="h-2.5 w-full rounded bg-foreground/[0.05]" />
                          <div className="h-2.5 w-3/4 rounded bg-foreground/[0.05]" />
                          <div className="h-2.5 w-1/2 rounded bg-foreground/[0.05]" />
                        </div>
                      </div>
                    </div>
                  )
                )}

              {/* Upgrade banner — only for free users */}
              {hiddenCount > 0 && planData?.current_plan === "free" && (
                <div className="flex flex-col gap-4 rounded-xl border border-primary/25 bg-card p-5 sm:flex-row sm:items-center sm:justify-between md:col-span-2">
                  <div className="space-y-0.5">
                    <p className="font-medium text-foreground">
                      +{hiddenCount} more possible match{hiddenCount !== 1 ? "es" : ""} hidden
                    </p>
                    <p className="text-sm text-foreground/55">
                      Upgrade to see every possible match.
                    </p>
                  </div>
                  <UpgradeTrigger
                    reason="generic"
                    className="inline-flex h-9 shrink-0 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    Upgrade
                  </UpgradeTrigger>
                </div>
              )}
            </div>
          )}

          {sensitiveCount > 0 && (
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 text-sm sm:flex-row sm:items-center sm:justify-between">
              <p className="text-foreground/65">
                {showSensitive
                  ? "Showing matches on adult and dating sites. A matching username doesn't mean the account is yours."
                  : `We hid ${sensitiveCount} possible match${sensitiveCount !== 1 ? "es" : ""} on adult or dating sites, which may belong to someone else.`}
              </p>
              <Button variant="outline" className="shrink-0 self-start bg-card sm:self-auto" aria-pressed={showSensitive} onClick={() => setShowSensitive((v) => !v)}>
                {showSensitive ? "Hide them" : "Show sensitive matches"}
              </Button>
            </div>
          )}
        </div>

        {/* Side column */}
        <div className="space-y-6">
          <Panel title="What we search for" description="Usernames, emails and phone numbers.">
            {isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : (
              <SelectorManager selectors={selectors} />
            )}
          </Panel>

          <Panel title="Remediation queue" description="Possible matches on sites that had a breach.">
            {isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : (
              <RemediationQueue
                profiles={profiles.map((p) => ({
                  shadow_profile_id: p.id,
                  site_name: p.site_name,
                  has_breach: p.has_breach,
                  profile_url: p.profile_url,
                }))}
                isPremium={isPremium}
              />
            )}
          </Panel>

          {/* Quick Nav */}
          <Panel flush>
            <p className="px-5 pb-1 pt-4 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50 sm:px-6">
              Quick links
            </p>
            <ul className="divide-y divide-border">
              {[
                { label: "Breaches", href: "/dashboard/breaches", icon: ShieldAlert },
                { label: "Accounts", href: "/dashboard/accounts", icon: Activity },
              ].map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="group flex items-center justify-between px-5 py-3 text-sm text-foreground/75 transition-colors hover:bg-muted/30 hover:text-foreground sm:px-6"
                  >
                    <span className="flex items-center gap-2.5">
                      <item.icon className="h-4 w-4 text-foreground/40" />
                      {item.label}
                    </span>
                    <ChevronRight className="h-4 w-4 text-foreground/30 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </PageShell>
  );
}

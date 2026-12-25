"use client";

import { useState } from "react";
import ServiceLogo from "@/components/service-logo";
import { Pill, type PillTone } from "@/components/app/surface";
import { Button } from "@/components/ui/button";
import { ExternalLink, EyeOff, Trash2, RotateCcw, X, AlertTriangle } from "lucide-react";

export type ShadowProfileStatus = "active" | "ignored" | "deleted";

export type ShadowProfile = {
  id: string;
  site_name: string;
  profile_url: string;
  risk_level: number;
  status: ShadowProfileStatus;
  last_verified_at: string;
  has_breach: boolean;
};

export default function ShadowCard({
  profile,
  onStatusChange,
  onDelete,
}: {
  profile: ShadowProfile;
  onStatusChange: (id: string, status: ShadowProfileStatus) => void;
  onDelete: (id: string) => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isHighRisk = profile.has_breach || profile.risk_level >= 4;
  const isMediumRisk = profile.risk_level >= 2 && profile.risk_level < 4;

  // Extract domain from URL
  const domain = (() => {
    try {
      return new URL(profile.profile_url).hostname.replace("www.", "");
    } catch {
      return profile.site_name;
    }
  })();

  // When we last saw the profile
  const discoveredDate = profile.last_verified_at
    ? new Date(profile.last_verified_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
    : "Unknown";

  const statusTone: PillTone =
    profile.status === "active" ? "success" : profile.status === "deleted" ? "danger" : "warning";

  const rows: { label: string; value: React.ReactNode }[] = [
    { label: "Site", value: profile.site_name },
    { label: "Match", value: "Same username" },
    { label: "Discovered", value: discoveredDate },
    { label: "Status", value: <Pill tone={statusTone} className="capitalize">{profile.status}</Pill> },
  ];
  if (profile.has_breach) {
    rows.push({ label: "Breach", value: <span className="text-red-600 dark:text-red-400">This site had one</span> });
  }

  const iconButton = "h-8 w-8 shrink-0 bg-card p-0 text-foreground/55 hover:text-foreground";

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-xl border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors ${
        isHighRisk ? "border-red-500/25" : isMediumRisk ? "border-amber-500/30" : "border-border"
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 p-5 pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white dark:bg-foreground/90">
            <ServiceLogo
              domain={domain}
              name={domain}
              initials={2}
              fallbackClassName="text-xs font-semibold text-foreground/60 uppercase dark:text-background/70"
            />
          </div>
          <p className="truncate font-medium text-foreground">{domain}</p>
        </div>
        {isHighRisk ? (
          <Pill tone="danger">High risk</Pill>
        ) : isMediumRisk ? (
          <Pill tone="warning">Medium</Pill>
        ) : (
          <Pill>Low</Pill>
        )}
      </div>

      {/* Data rows */}
      <dl className="divide-y divide-border border-y border-border">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-4 px-5 py-2.5 text-sm">
            <dt className="text-foreground/55">{r.label}</dt>
            <dd className="min-w-0 truncate text-right text-foreground/80">{r.value}</dd>
          </div>
        ))}
      </dl>

      {/* Actions */}
      <div className="mt-auto flex gap-2 p-4">
        <Button
          variant="outline"
          size="sm"
          onClick={() => window.open(profile.profile_url, "_blank")}
          className="h-8 flex-1 gap-1.5 bg-card"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Visit
        </Button>
        {profile.status === "active" && (
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onStatusChange(profile.id, "ignored")}
              className={iconButton}
              title="Not me"
              aria-label="Not me"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onStatusChange(profile.id, "deleted")}
              className={iconButton}
              title="Mark as deleted"
              aria-label="Mark as deleted"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </>
        )}
        {profile.status !== "active" && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onStatusChange(profile.id, "active")}
            className={iconButton}
            title="Restore to active"
            aria-label="Restore to active"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </Button>
        )}
        {/* Hard delete — available from any status */}
        {confirmDelete ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setConfirmDelete(false);
              onDelete(profile.id);
            }}
            className="h-8 gap-1 border-red-500/40 bg-red-500/10 px-2.5 text-red-700 hover:bg-red-500/15 dark:text-red-400"
            title="Confirm permanent deletion"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Confirm
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setConfirmDelete(true)}
            onBlur={() => setConfirmDelete(false)}
            className={`${iconButton} hover:text-red-600 dark:hover:text-red-400`}
            title="Remove permanently"
            aria-label="Remove permanently"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}

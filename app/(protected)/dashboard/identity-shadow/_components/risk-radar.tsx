"use client";

import { Pill } from "@/components/app/surface";

/** Shadow footprint: how many profiles were found and how many are critical. */
export default function RiskRadar({
  totalCount,
  criticalCount,
  isScanning,
}: {
  totalCount: number;
  criticalCount: number;
  isScanning: boolean;
}) {
  return (
    <div className="flex h-full flex-col justify-between gap-6">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">
          Shadow Footprint
        </span>
        {isScanning && (
          <Pill tone="success" icon={<span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" aria-hidden />}>
            Scanning
          </Pill>
        )}
      </div>
      <span className="space-y-1">
        <span className="block text-3xl font-semibold tracking-tight tabular-nums text-foreground">
          {totalCount}
        </span>
        <span className="flex flex-wrap items-center gap-2 text-xs text-foreground/50">
          {totalCount === 1 ? "Profile found" : "Profiles found"}
          {criticalCount > 0 && (
            <Pill tone="danger" className="tabular-nums">
              {criticalCount} critical
            </Pill>
          )}
        </span>
      </span>
    </div>
  );
}

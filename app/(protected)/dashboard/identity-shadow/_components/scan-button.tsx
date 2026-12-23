"use client";

import { Scan, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export type ScanStatus =
  | "starting"
  | "scanning"
  | "processing"
  | "completed"
  | "failed"
  | null;

type ScanButtonProps = {
  isScanning: boolean;
  progress: number;
  status: ScanStatus;
  foundCount: number;
  message: string | null;
  onScan: () => void;
};

const STATUS_LABELS: Record<string, string> = {
  starting: "Starting…",
  scanning: "Scanning…",
  processing: "Processing…",
};

export default function ScanButton({
  isScanning,
  progress,
  status,
  foundCount,
  message,
  onScan,
}: ScanButtonProps) {
  return (
    <div className="flex items-center gap-4">
      {/* Progress info shown while scanning */}
      {isScanning && status && (
        <div className="hidden items-center gap-3 text-sm text-foreground/55 sm:flex">
          {message && (
            <span className="max-w-[180px] truncate">
              {message}
            </span>
          )}
          {foundCount > 0 && (
            <span className="font-medium tabular-nums text-primary">
              {foundCount} found
            </span>
          )}
          <div className="flex items-center gap-2">
            <div className="h-1 w-16 overflow-hidden rounded-full bg-foreground/[0.07]">
              <div
                className="h-full rounded-full bg-primary transition-all duration-500 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="text-xs tabular-nums text-foreground/55">
              {progress}%
            </span>
          </div>
        </div>
      )}

      <Button onClick={onScan} disabled={isScanning} className="gap-2">
        {isScanning ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            {STATUS_LABELS[status ?? "scanning"] ?? "Scanning…"}
          </>
        ) : (
          <>
            <Scan className="h-4 w-4" />
            Scan now
          </>
        )}
      </Button>
    </div>
  );
}

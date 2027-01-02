"use client";

// Shown after paying while there are no results yet: the one step that gets them (lib/first-results). When the
// scan finishes, the page this sits on shows the first accounts to delete.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Panel } from "@/components/app/surface";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { trackFunnel } from "@/lib/analytics";
import { firstScanStep } from "@/lib/first-results";
import ConnectInboxButtons from "./connect_inbox_buttons";

type Status = { status: string | null; progress: number | null; anyActive: boolean; hasCompletedScan: boolean };

async function getJson<T>(url: string): Promise<T> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load ${url}`);
    return res.json();
}

export default function FirstScanStep({ onResults }: { onResults: () => void }) {
    const [starting, setStarting] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);

    // includeRead: reading the status here must not use up the dashboard's "scan complete" notice
    const { data: scan, refetch } = useQuery<Status>({
        queryKey: ["latestSweep", "after-paying"],
        queryFn: () => getJson("/api/sweep/status/latest?includeRead=true"),
        refetchInterval: (q) => (q.state.data?.anyActive ? 5_000 : false),
    });
    const { data: gmail } = useQuery<{ accounts: unknown[] }>({ queryKey: ["gmailAccount"], queryFn: () => getJson("/api/gmail_account") });
    const { data: outlook } = useQuery<{ accounts: unknown[] }>({ queryKey: ["microsoftAccount"], queryFn: () => getJson("/api/microsoft_account") });

    // Only a scan that finishes while the page is open: an inbox with no accounts would ask forever
    const wasScanning = useRef(false);
    useEffect(() => {
        if (scan?.anyActive) wasScanning.current = true;
        else if (wasScanning.current && scan?.hasCompletedScan) {
            wasScanning.current = false;
            onResults();
        }
    }, [scan, onResults]);

    if (!scan || !gmail || !outlook) return null;

    const step = firstScanStep({
        anyActive: scan.anyActive,
        status: scan.status,
        inboxes: (gmail.accounts?.length ?? 0) + (outlook.accounts?.length ?? 0),
    });
    // The scan finished and found no accounts
    if (scan.hasCompletedScan && step !== "scanning") return null;

    const start = async () => {
        setStarting(true);
        setProblem(null);
        try {
            const res = await fetch("/api/sweep/run-all", { method: "POST" });
            const json = await res.json().catch(() => ({}));
            if (!res.ok && json.code !== "SWEEP_IN_PROGRESS") {
                setProblem(json.message ?? "We couldn't start your scan. Please try again, or start it from your dashboard.");
                return;
            }
            if (res.ok) trackFunnel({ name: "sweep_started", props: { provider: "all" } });
            await refetch();
        } catch {
            setProblem("We couldn't start your scan. Please try again, or start it from your dashboard.");
        } finally {
            setStarting(false);
        }
    };

    if (step === "scanning") {
        const pct = Math.max(0, Math.min(99, Math.round(scan.progress ?? 0)));
        return (
            <Panel tone="success" title="Your first scan is running">
                <div className="space-y-4">
                    <div className="h-1.5 overflow-hidden rounded-full bg-foreground/[0.07]" role="progressbar" aria-label="Scan progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${Math.max(pct, 2)}%` }} />
                    </div>
                    <p className="text-sm leading-relaxed text-foreground/70">
                        It usually takes 5 to 25 minutes. Stay here and we&apos;ll show you the first accounts to delete, or close
                        this page and we&apos;ll email you when it&apos;s done.
                    </p>
                </div>
            </Panel>
        );
    }

    if (step === "connect") {
        return (
            <Panel tone="success" title="One step left: connect your inbox">
                <div className="space-y-4">
                    <p className="text-sm leading-relaxed text-foreground/70">
                        Your plan is ready, but we need an inbox to find your accounts. We can read your email, not change or
                        delete it.{" "}
                        <Link href="/inbox-access" className="font-medium text-primary underline-offset-4 hover:underline">
                            See what we read and keep
                        </Link>
                    </p>
                    <ConnectInboxButtons placement="after_paying" />
                </div>
            </Panel>
        );
    }

    return (
        <Panel tone="success" title={step === "failed" ? "Your last scan didn't finish" : "Run your first scan"}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm leading-relaxed text-foreground/70">
                    {step === "failed"
                        ? "Try it again. If it stops once more, your dashboard says why."
                        : "Your inbox is connected. A scan finds your accounts, so you can start deleting the ones you don't use."}
                </p>
                <Button className="shrink-0 gap-2" onClick={start} disabled={starting}>
                    {starting && <Spinner className="h-4 w-4" />}
                    {step === "failed" ? "Scan again" : "Start my scan"}
                </Button>
            </div>
            {problem && (
                <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">
                    {problem}
                </p>
            )}
        </Panel>
    );
}

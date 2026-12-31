"use client";

// The first thing someone coming back sees: what changed since their last visit, what's waiting on them,
// and a new scan when one is due. Hidden when there's nothing real to say (lib/whats-new decides).
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronRight, Clock, Gift, Mail, ScanSearch, ShieldAlert, UserPlus, type LucideIcon } from "lucide-react";
import { Panel, Pill } from "@/components/app/surface";
import { Button } from "@/components/ui/button";
import { trackFunnel } from "@/lib/analytics";
import { formatDay } from "@/lib/deletion-status";
import { awayBucket, currentVisit, parseVisit, type Visit } from "@/lib/last-visit";
import { changesSince, shouldOfferScan, shownWaiting, type Change, type ScanStatus, type WaitingItem, type WhatsNewResponse } from "@/lib/whats-new";

export const WHATS_NEW_QUERY_KEY = ["whats-new"];

/** This visit and the one before it, from this browser's own storage. */
function recordVisit(visitor: string): Visit {
    const key = `gs_last_visit:${visitor}`;
    try {
        const visit = currentVisit(parseVisit(localStorage.getItem(key)), Date.now());
        localStorage.setItem(key, JSON.stringify({ seen: visit.seen, previous: visit.previous }));
        return visit;
    } catch {
        // Storage blocked: treat it as a first visit
        return currentVisit(null, Date.now());
    }
}

function newsFor(data: WhatsNewResponse, visit: Visit, now: Date) {
    const changes = changesSince(data, visit.previous, now);
    const offerScan = shouldOfferScan(data.scan, now);
    return { changes, offerScan, hasNews: changes.length > 0 || data.waiting.length > 0 || offerScan };
}

export function useWhatsNew() {
    return useQuery({
        queryKey: WHATS_NEW_QUERY_KEY,
        queryFn: async () => {
            const res = await fetch("/api/dashboard/whats-new");
            if (!res.ok) throw new Error("Couldn't load what's new");
            const data: WhatsNewResponse = await res.json();
            const visit = recordVisit(data.visitor);
            // Once per visit: did they come back, and did we have anything for them?
            if (data.scanned && visit.returned && visit.previous !== null) {
                const { hasNews } = newsFor(data, visit, new Date());
                trackFunnel({ name: "dashboard_returned", props: { away: awayBucket(visit.previous, visit.seen), paid: data.paid, has_news: hasNews } });
            }
            return { ...data, visit };
        },
        staleTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: 1,
    });
}

const CHANGE_ICON: Record<Change["key"], LucideIcon> = { breaches: ShieldAlert, accounts: UserPlus, money: Gift };
const WAITING_ICON: Record<WaitingItem["kind"], LucideIcon> = { request: Mail, expiring: Clock };

function Row({ icon: Icon, title, detail, href, pill, onClick }: { icon: LucideIcon; title: string; detail: string; href: string; pill?: string; onClick: () => void }) {
    return (
        <li>
            <Link href={href} onClick={onClick} className="group flex items-start gap-4 px-5 py-4 transition-colors hover:bg-muted/30 sm:px-6">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-foreground/60" aria-hidden />
                <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-medium text-foreground">{title}</span>
                        {pill && <Pill tone="warning">{pill}</Pill>}
                    </span>
                    <span className="block text-sm text-foreground/60">{detail}</span>
                </span>
                <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-foreground/60 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
        </li>
    );
}

function daysAgo(iso: string, now: Date) {
    const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000);
    return `${days} day${days === 1 ? "" : "s"} ago`;
}

function ScanRow({ scan, now }: { scan: ScanStatus; now: Date }) {
    const queryClient = useQueryClient();
    const inbox = scan.inbox!;
    const start = useMutation({
        mutationFn: async () => {
            const res = await fetch("/api/sweep/run", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: inbox.email, email_provider: inbox.provider }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(json.message || "Please try again later.");
        },
        onSuccess: () => {
            trackFunnel({ name: "sweep_started", props: { provider: inbox.provider } });
            toast.success("Your scan has started", { description: "You can close this page. We'll keep working." });
        },
        onError: (e: Error) => toast.error("Couldn't start your scan", { description: e.message }),
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ["latestSweep"] });
            queryClient.invalidateQueries({ queryKey: WHATS_NEW_QUERY_KEY });
        },
    });
    const month = now.toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });

    return (
        <li className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
            <div className="flex min-w-0 flex-1 items-start gap-4">
                <ScanSearch className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0 space-y-0.5">
                    <p className="font-medium text-foreground">
                        {scan.left === null ? `Your free ${month} scan is ready` : `You have ${scan.left} scan${scan.left === 1 ? "" : "s"} left`}
                    </p>
                    <p className="wrap-break-word text-sm text-foreground/60">
                        Your last scan was {daysAgo(scan.lastScanAt, now)}. A new one checks the email that&apos;s arrived in {inbox.email} since its last scan.
                    </p>
                </div>
            </div>
            <Button
                className="ml-9 shrink-0 self-start sm:ml-0 sm:self-center"
                disabled={start.isPending || start.isSuccess}
                onClick={() => {
                    trackFunnel({ name: "return_item_clicked", props: { item: "scan" } });
                    start.mutate();
                }}
            >
                {start.isPending ? "Starting…" : start.isSuccess ? "Started" : "Scan now"}
            </Button>
        </li>
    );
}

export default function WhatsNew() {
    const { data } = useWhatsNew();
    if (!data?.scanned) return null;

    const now = new Date();
    const { visit, waiting } = data;
    const { changes, offerScan, hasNews } = newsFor(data, visit, now);
    if (!hasNews) return null;
    const shown = shownWaiting(waiting);

    const title =
        changes.length > 0
            ? visit.previous !== null ? `Since your last visit on ${formatDay(new Date(visit.previous).toISOString())}` : "In the last 30 days"
            : waiting.length > 0 ? "Waiting on you" : "Time for a fresh look";
    const clicked = (item: WaitingItem["kind"] | Change["key"]) => trackFunnel({ name: "return_item_clicked", props: { item } });

    return (
        <Panel flush title={title}>
            <ul className="divide-y divide-border">
                {shown.map((w) => (
                    <Row key={w.id} icon={WAITING_ICON[w.kind]} title={w.title} detail={w.detail} href={w.href} pill={w.kind === "request" ? "Needs you" : "Expiring"} onClick={() => clicked(w.kind)} />
                ))}
                {waiting.length > shown.length && (
                    <li className="px-5 py-3 pl-14 text-sm text-foreground/60 sm:px-6 sm:pl-15">
                        {waiting.length - shown.length} more waiting in{" "}
                        <Link href="/dashboard/accounts?tab=deletions" className="underline underline-offset-4">Deletions</Link> and{" "}
                        <Link href="/dashboard/value-recovery" className="underline underline-offset-4">Value Recovery</Link>
                    </li>
                )}
                {changes.map((c) => (
                    <Row key={c.key} icon={CHANGE_ICON[c.key]} title={c.title} detail={c.detail} href={c.href} onClick={() => clicked(c.key)} />
                ))}
                {offerScan && data.scan && <ScanRow scan={data.scan} now={now} />}
            </ul>
        </Panel>
    );
}

"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ExternalLink } from "lucide-react";
import ServiceLogo from "@/components/service-logo";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { TableRowsSkeleton } from "@/components/ui/table-skeleton";
import { formatDate } from "@/utils/format_date";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import {
    REPLY_LABEL,
    daysWaiting,
    requestLinks,
    isV2,
    nextStep,
    statusMeta,
    wasSent,
    type DeletionRequestState,
} from "@/lib/deletion-status";
import { useMarkDeleted } from "../../accounts/use_mark_deleted";
import RequestActionsV2 from "../../deletion_requests/request_actions_v2";

export type DeletionFilter = "all" | "attention" | "open" | "done";

export interface DeletionRequestRow extends DeletionRequestState {
    id: string;
    user_service_id: string;
    sender_email: string | null;
    receiver_email: string | null;
    completed_at: string | null;
    updated_at: string;
    last_follow_up_at: string | null;
    last_reply_at: string | null;
    last_reply_message_id: string | null;
    thread_id: string | null;
    gmail_message_id?: string | null;
    user_service: {
        id: string;
        service: { id: string; name: string; domain: string; logo_url: string | null } | null;
    } | null;
}

export interface DeletionRequestsResult {
    requests: DeletionRequestRow[];
    total: number;
    counts?: Record<DeletionFilter, number>;
}

interface DeletionRequestsTableProps {
    deletionRequestsResult: DeletionRequestsResult | undefined;
    deletionRequestsStatus: "pending" | "error" | "success";
    page: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    filter: DeletionFilter;
    onFilterChange: (filter: DeletionFilter) => void;
}

const FILTERS: { value: DeletionFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "attention", label: "Needs you" },
    { value: "open", label: "In progress" },
    { value: "done", label: "Deleted" },
];

function serviceName(r: DeletionRequestRow) {
    return r.user_service?.service?.name || "Unknown service";
}

function StatusBadge({ r }: { r: Pick<DeletionRequestState, "status" | "flow_version"> }) {
    const meta = statusMeta(r);
    return (
        <Badge variant="outline" className={meta.className}>
            {meta.label}
        </Badge>
    );
}

function ServiceCell({ r }: { r: DeletionRequestRow }) {
    const service = r.user_service?.service;
    return (
        <div className="flex items-center gap-2">
            {service && (
                <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded">
                    <ServiceLogo
                        src={service.logo_url}
                        domain={service.domain}
                        name={service.name}
                        fallbackClassName="text-[10px] font-bold text-foreground/55"
                    />
                </span>
            )}
            <Link href={`/dashboard/accounts/${r.user_service_id}`} className="hover:underline underline-offset-4">
                {serviceName(r)}
            </Link>
        </div>
    );
}

/** The latest thing that happened, newest first. */
function lastActivity(r: DeletionRequestRow) {
    if (r.status === "queued") return { label: "Sending soon", at: r.scheduled_send_at ?? r.updated_at };
    if (r.last_reply_at) return { label: REPLY_LABEL[r.last_reply_category ?? ""] ?? "They replied", at: r.last_reply_at };
    if (r.last_follow_up_at) return { label: `Followed up (${r.follow_up_count ?? 1}×)`, at: r.last_follow_up_at };
    if (r.sent_at) return { label: "Request sent", at: r.sent_at };
    if (r.status === "completed") return { label: "Marked deleted", at: r.completed_at ?? r.updated_at };
    return { label: "Updated", at: r.updated_at };
}

/** Days since it went out, while the company still owes an answer. */
function waitingLabel(r: DeletionRequestRow) {
    if (["completed", "queued", "drafted", "failed", "refused"].includes(r.status)) return null;
    const days = daysWaiting(r);
    return days === null ? null : `${days} day${days === 1 ? "" : "s"}`;
}

/** Requests only the user can move forward, shown above the table. */
function AttentionCards() {
    const { data } = useQuery<DeletionRequestsResult>({
        queryKey: ["deletion_requests", "attention"],
        queryFn: async () => {
            const res = await fetch("/api/deletion_requests?filter=attention&pageSize=6");
            if (!res.ok) throw new Error("Failed to fetch deletion requests");
            return res.json();
        },
    });
    const items = data?.requests ?? [];
    if (items.length === 0) return null;

    return (
        <section aria-labelledby="deletions-attention" className="space-y-3">
            <h2 id="deletions-attention" className="flex items-center gap-2 text-sm font-medium text-foreground">
                <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                Needs your attention
                {data && data.total > items.length && (
                    <span className="text-xs font-normal text-foreground/55">
                        Showing {items.length} of {data.total}
                    </span>
                )}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((r) => {
                    const replyUrl = requestLinks(r).reply;
                    return (
                        <div key={r.id} className="flex flex-col rounded-lg border border-amber-500/25 bg-amber-500/5 p-4">
                            <div className="flex items-center justify-between gap-2 text-sm font-medium text-foreground">
                                <ServiceCell r={r} />
                                <StatusBadge r={r} />
                            </div>
                            <p className="mt-2 flex-1 text-xs leading-relaxed text-foreground/70">{nextStep(r, serviceName(r))}</p>
                            {isV2(r) ? (
                                <div className="mt-3">
                                    <RequestActionsV2 request={r} serviceName={serviceName(r)} accountHref={`/dashboard/accounts/${r.user_service_id}`} compact />
                                </div>
                            ) : (
                            <div className="mt-3 flex flex-wrap gap-2">
                                {replyUrl && (
                                    <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" asChild>
                                        <a href={replyUrl} target="_blank" rel="noopener noreferrer">
                                            Open their reply <ExternalLink className="h-3 w-3" />
                                        </a>
                                    </Button>
                                )}
                                <Button size="sm" variant="ghost" className="h-8 text-xs" asChild>
                                    <Link href={`/dashboard/accounts/${r.user_service_id}`}>View account</Link>
                                </Button>
                            </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </section>
    );
}

export default function DeletionRequestsTable({
    deletionRequestsResult,
    deletionRequestsStatus,
    page,
    pageSize,
    onPageChange,
    filter,
    onFilterChange,
}: DeletionRequestsTableProps) {
    const isLoading = deletionRequestsStatus === "pending";
    const requests = deletionRequestsResult?.requests || [];
    const total = deletionRequestsResult?.total ?? 0;
    const counts = deletionRequestsResult?.counts;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const { restore } = useMarkDeleted();
    // Which row's restore is in flight, so only that row shows a spinner
    const restoringId = restore.isPending ? restore.variables?.[0] : undefined;

    return (
        <div className="space-y-6">
            <p className="text-sm text-foreground/60">
                GhostSweep sends each request from the inbox the account was found in (Gmail or Outlook) and tracks the reply. The company does the deletion, and you tell us when it&apos;s done.
            </p>
            <AttentionCards />

            <div className="space-y-4">
                <div role="radiogroup" aria-label="Filter deletion requests" className="flex flex-wrap gap-2">
                    {FILTERS.map((f) => (
                        <button
                            key={f.value}
                            type="button"
                            role="radio"
                            aria-checked={filter === f.value}
                            onClick={() => onFilterChange(f.value)}
                            className={cn(
                                "rounded-md border px-3 py-1.5 text-xs transition-colors",
                                filter === f.value
                                    ? "border-foreground bg-foreground text-background"
                                    : "border-foreground/15 text-foreground/65 hover:text-foreground"
                            )}
                        >
                            {f.label}
                            {counts && <span className="ml-1.5 tabular-nums opacity-70">{counts[f.value]}</span>}
                        </button>
                    ))}
                </div>

                <div className="rounded-md border border-foreground/10 bg-background/20 overflow-hidden">
                    <Table>
                        <TableHeader>
                            <TableRow className="border-foreground/10 hover:bg-foreground/5">
                                <TableHead className="text-foreground/60">Service</TableHead>
                                <TableHead className="text-foreground/60">Status</TableHead>
                                <TableHead className="text-foreground/60 hidden md:table-cell">Last activity</TableHead>
                                <TableHead className="text-foreground/60 hidden md:table-cell">Waiting</TableHead>
                                <TableHead className="text-foreground/60 sr-only">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                <TableRowsSkeleton rows={3} columns={5} />
                            ) : requests.length > 0 ? (
                                requests.map((r) => {
                                    const activity = lastActivity(r);
                                    const replyUrl = requestLinks(r).reply;
                                    const selfMarked = r.status === "completed" && !wasSent(r);
                                    return (
                                        <TableRow key={r.id} className="animate-content-in border-foreground/10 hover:bg-foreground/2">
                                            <TableCell className="font-medium text-foreground align-top">
                                                <ServiceCell r={r} />
                                            </TableCell>
                                            <TableCell className="align-top">
                                                <StatusBadge r={r} />
                                                <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-foreground/60 whitespace-normal">
                                                    {nextStep(r, serviceName(r))}
                                                </p>
                                            </TableCell>
                                            <TableCell className="hidden md:table-cell align-top text-xs text-foreground/70">
                                                <p>{activity.label}</p>
                                                <p className="text-foreground/50">{formatDate(activity.at)}</p>
                                            </TableCell>
                                            <TableCell className="hidden md:table-cell align-top text-xs text-foreground/70 tabular-nums">
                                                {waitingLabel(r) ?? <span className="text-foreground/35">–</span>}
                                            </TableCell>
                                            <TableCell className="text-right align-top">
                                                {isV2(r) ? (
                                                    <div className="max-w-xs ml-auto">
                                                        <RequestActionsV2
                                                            request={r}
                                                            serviceName={serviceName(r)}
                                                            accountHref={`/dashboard/accounts/${r.user_service_id}`}
                                                            compact
                                                        />
                                                    </div>
                                                ) : (<>
                                                {replyUrl && (
                                                    <Button variant="ghost" size="sm" className="gap-1 text-xs text-foreground/60 hover:text-foreground" asChild>
                                                        <a href={replyUrl} target="_blank" rel="noopener noreferrer">
                                                            Reply <ExternalLink className="h-3 w-3" />
                                                        </a>
                                                    </Button>
                                                )}
                                                {selfMarked && r.user_service && (
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        className="text-xs text-foreground/60 hover:text-foreground"
                                                        title="Not actually deleted? Move it back to your accounts."
                                                        onClick={() => restore.mutate([r.user_service!.id])}
                                                        disabled={restore.isPending}
                                                    >
                                                        {restoringId === r.user_service.id ? <Spinner className="h-3 w-3" /> : "Restore"}
                                                    </Button>
                                                )}
                                                </>)}
                                            </TableCell>
                                        </TableRow>
                                    );
                                })
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={5} className="h-24 text-center text-foreground/55">
                                        {filter === "all" ? "No deletion requests yet." : "Nothing here."}
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </div>
                {pageCount > 1 && (
                    <div className="flex items-center justify-end gap-3 text-xs text-foreground/60">
                        <span>
                            Page {page} of {pageCount}
                        </span>
                        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
                            Previous
                        </Button>
                        <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
                            Next
                        </Button>
                    </div>
                )}
            </div>
        </div>
    );
}

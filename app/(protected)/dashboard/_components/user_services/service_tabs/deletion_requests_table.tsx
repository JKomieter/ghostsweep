"use client";

import React from "react";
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
import { useMarkDeleted } from "../../accounts/use_mark_deleted";

interface DeletionRequest {
    id: string;
    status: string;
    sent_at: string | null;
    updated_at: string;
    user_service: {
        id: string;
        service: {
            id: string;
            name: string;
            domain: string;
            category: string | null;
            logo_url: string | null;
            is_breached: boolean | null;
        };
    } | null;
}

interface DeletionRequestsTableProps {
    deletionRequestsResult: {
        requests: DeletionRequest[];
        total: number;
    };
    deletionRequestsStatus: "pending" | "error" | "success";
    page: number;
    pageSize: number;
    onPageChange: (page: number) => void;
}

export default function DeletionRequestsTable({
    deletionRequestsResult,
    deletionRequestsStatus,
    page,
    pageSize,
    onPageChange,
}: DeletionRequestsTableProps) {
    const isLoading = deletionRequestsStatus === "pending";
    const requests = deletionRequestsResult?.requests || [];
    const total = deletionRequestsResult?.total ?? 0;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const { restore } = useMarkDeleted();
    // Which row's restore is in flight, so only that row shows a spinner
    const restoringId = restore.isPending ? restore.variables?.[0] : undefined;

    const getStatusBadge = (status: string) => {
        const statusMap: Record<string, { label: string; className: string }> = {
            drafted: { label: "Drafted", className: "bg-foreground/10 text-foreground/75 border-foreground/20" },
            sent: { label: "Sent", className: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20" },
            received: { label: "Reply Received", className: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20" },
            needs_verification: { label: "Needs Verification", className: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-300 border-yellow-500/20" },
            in_progress: { label: "In Progress", className: "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20" },
            completed: { label: "Completed", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20" },
            failed: { label: "Failed", className: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20" },
            expired: { label: "Expired", className: "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/20" },
        };

        const statusInfo = statusMap[status] || statusMap.drafted;

        return (
            <Badge variant="outline" className={statusInfo.className}>
                {statusInfo.label}
            </Badge>
        );
    };

    return (
        <div className="space-y-4">
            <div className="rounded-md border border-foreground/10 bg-background/20 overflow-hidden">
                <Table>
                    <TableHeader>
                        <TableRow className="border-foreground/10 hover:bg-foreground/5">
                            <TableHead className="text-foreground/60">Service</TableHead>
                            <TableHead className="text-foreground/60">Status</TableHead>
                            <TableHead className="text-foreground/60">Sent Date</TableHead>
                            <TableHead className="text-foreground/60">Last Updated</TableHead>
                            <TableHead className="text-foreground/60 sr-only">Actions</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {isLoading ? (
                            <TableRowsSkeleton rows={3} columns={5} />
                        ) : requests.length > 0 ? (
                            requests.map((request) => (
                                <TableRow
                                    key={request.id}
                                    className="animate-content-in border-foreground/10 hover:bg-foreground/2"
                                >
                                    <TableCell className="font-medium text-foreground">
                                        <div className="flex items-center gap-2">
                                            {request.user_service?.service && (
                                                <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded">
                                                    <ServiceLogo
                                                        src={request.user_service.service.logo_url}
                                                        domain={request.user_service.service.domain}
                                                        name={request.user_service.service.name}
                                                        fallbackClassName="text-[10px] font-bold text-foreground/55"
                                                    />
                                                </span>
                                            )}
                                            <span>{request.user_service?.service?.name || "Unknown Service"}</span>
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        {getStatusBadge(request.status)}
                                    </TableCell>
                                    <TableCell className="text-foreground/80">
                                        {request.sent_at ? formatDate(request.sent_at) : "Not sent"}
                                    </TableCell>
                                    <TableCell className="text-foreground/60">
                                        {formatDate(request.updated_at)}
                                    </TableCell>
                                    <TableCell className="text-right">
                                        {request.status === "completed" && request.user_service && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="text-xs text-foreground/60 hover:text-foreground"
                                                title="Not actually deleted? Move it back to your accounts."
                                                onClick={() => restore.mutate([request.user_service!.id])}
                                                disabled={restore.isPending}
                                            >
                                                {restoringId === request.user_service.id ? <Spinner className="h-3 w-3" /> : "Restore"}
                                            </Button>
                                        )}
                                    </TableCell>
                                </TableRow>
                            ))
                        ) : (
                            <TableRow>
                                <TableCell colSpan={5} className="h-24 text-center text-foreground/55">
                                    No deletion requests found.
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>
            {pageCount > 1 && (
                <div className="flex items-center justify-end gap-3 text-xs text-foreground/60">
                    <span>Page {page} of {pageCount}</span>
                    <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
                        Previous
                    </Button>
                    <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
                        Next
                    </Button>
                </div>
            )}
        </div>
    );
}
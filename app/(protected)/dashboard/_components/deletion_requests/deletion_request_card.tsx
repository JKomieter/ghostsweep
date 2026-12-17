"use client";

import { AlertCircle, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatDate } from "@/utils/format_date";
import {
    REPLY_LABEL,
    formatDay,
    isV2,
    mailboxName,
    needsAttention,
    nextStep,
    requestLinks,
    statusMeta,
    wasSent,
    type DeletionRequestState,
} from "@/lib/deletion-status";
import RequestActionsV2 from "./request_actions_v2";

export type DeletionRequestDetails = DeletionRequestState & {
    id: string;
    created_at: string;
    completed_at: string | null;
    receiver_email: string | null;
    sender_email: string | null;
    last_follow_up_at: string | null;
    last_reply_at: string | null;
    last_reply_message_id: string | null;
    thread_id: string | null;
    gmail_message_id?: string | null;
};

type Step = { label: string; detail?: string; at?: string | null; future?: boolean; link?: { href: string; label: string } };

function steps(r: DeletionRequestDetails): Step[] {
    if (isV2(r) && r.status === "queued") {
        return [{ label: `Queued to send from your ${mailboxName(r)}`, detail: r.scheduled_send_at ? `sends ${formatDay(r.scheduled_send_at)}` : undefined, at: r.created_at }];
    }
    if (!wasSent(r)) {
        return r.status === "completed"
            ? [{ label: "You marked this account as deleted", at: r.completed_at ?? r.created_at }]
            : [{ label: "Started", at: r.created_at }];
    }

    const links = requestLinks(r);
    const sentEmail = links.sent;
    const reply = links.reply;
    const list: Step[] = [
        {
            label: "Request sent",
            detail: r.receiver_email ? `to ${r.receiver_email}` : undefined,
            at: r.sent_at,
            link: sentEmail ? { href: sentEmail, label: `View in ${links.mailbox}` } : undefined,
        },
    ];
    if ((r.follow_up_count ?? 0) > 0) {
        list.push({ label: `Followed up ${r.follow_up_count}×`, at: r.last_follow_up_at });
    }
    if (r.last_reply_at) {
        list.push({
            label: REPLY_LABEL[r.last_reply_category ?? ""] ?? "They replied",
            at: r.last_reply_at,
            link: reply ? { href: reply, label: "Open their reply" } : undefined,
        });
    }
    if (r.status === "sent" && r.next_follow_up_at) {
        list.push({ label: `Next follow-up ${formatDay(r.next_follow_up_at)}`, detail: "if they haven't replied", future: true });
    }
    if (isV2(r) && r.status === "sent" && (r.follow_up_count ?? 0) === 0 && r.follow_up_due_at) {
        const due = new Date(r.follow_up_due_at).getTime() <= Date.now();
        list.push(
            r.auto_follow_up
                ? {
                      label: due ? "Sending the follow-up" : `Automatic follow-up ${formatDay(r.follow_up_due_at)}`,
                      detail: "if they haven't confirmed by then",
                      future: true,
                  }
                : {
                      label: due ? "Follow-up due" : `Follow-up ${formatDay(r.follow_up_due_at)}`,
                      detail: r.legal_due_at ? "their legal deadline to answer" : "if they haven't replied",
                      future: !due,
                  },
        );
    }
    if (isV2(r) && r.status === "no_reply") list.push({ label: "No reply after the follow-up", at: r.no_reply_at });
    return list;
}

export default function DeletionRequestCard({
    request,
    serviceName,
    deletionUrl,
}: {
    request: DeletionRequestDetails;
    serviceName: string;
    /** The service's own deletion page, offered when email can't finish the job. */
    deletionUrl: string | null;
}) {
    const meta = statusMeta(request);
    const v2 = isV2(request);
    const attention = needsAttention(request);
    const replyUrl = requestLinks(request).reply;
    const offerDeletionPage =
        !!deletionUrl &&
        (request.status === "failed" || request.status === "no_reply" || request.status === "refused" || (!isV2(request) && request.status === "sent" && attention));

    return (
        <Card className="border-foreground/10 bg-card">
            <CardHeader className="pb-3">
                <CardTitle className="text-lg flex items-center gap-2">
                    Deletion Request
                    <Badge variant="outline" className={cn("ml-2", meta.className)}>
                        {meta.label}
                    </Badge>
                </CardTitle>
                <p className="text-sm text-foreground/65">{nextStep(request, serviceName)}</p>
            </CardHeader>
            <CardContent className="space-y-5">
                {v2 && <RequestActionsV2 request={request} serviceName={serviceName} />}
                {v2 && offerDeletionPage && (
                    <Button size="sm" className="gap-1.5" asChild>
                        <a href={deletionUrl!} target="_blank" rel="noopener noreferrer">
                            Open deletion page <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                    </Button>
                )}
                {!v2 && attention && (replyUrl || offerDeletionPage) && (
                    <div className="flex flex-col gap-3 rounded-lg border border-amber-500/25 bg-amber-500/5 p-4">
                        <p className="flex items-start gap-2 text-sm text-foreground/80">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                            {request.status === "needs_verification"
                                ? "Reply to them from your Gmail with what they asked for. We'll keep tracking the thread."
                                : "Email didn't finish the job. Their deletion page is the next best route."}
                        </p>
                        <div className="flex flex-wrap gap-2 pl-6">
                            {replyUrl && (
                                <Button size="sm" variant="outline" className="gap-1.5" asChild>
                                    <a href={replyUrl} target="_blank" rel="noopener noreferrer">
                                        Open their reply <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                </Button>
                            )}
                            {offerDeletionPage && (
                                <Button size="sm" className="gap-1.5" asChild>
                                    <a href={deletionUrl!} target="_blank" rel="noopener noreferrer">
                                        Open deletion page <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                </Button>
                            )}
                        </div>
                    </div>
                )}

                <ol className="relative space-y-4 border-l border-foreground/10 pl-5">
                    {steps(request).map((step, i) => (
                        <li key={i} className="relative">
                            <span
                                aria-hidden="true"
                                className={cn(
                                    "absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2",
                                    step.future ? "border-foreground/25 bg-background" : "border-primary bg-primary"
                                )}
                            />
                            <p className={cn("text-sm", step.future ? "text-foreground/55" : "text-foreground")}>{step.label}</p>
                            <p className="text-xs text-foreground/50">
                                {[step.detail, step.at && !step.future ? formatDate(step.at) : null].filter(Boolean).join(" · ")}
                                {step.link && (
                                    <>
                                        {" · "}
                                        <a
                                            href={step.link.href}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-emerald-700 dark:text-emerald-400 hover:underline"
                                        >
                                            {step.link.label}
                                        </a>
                                    </>
                                )}
                            </p>
                        </li>
                    ))}
                </ol>
            </CardContent>
        </Card>
    );
}

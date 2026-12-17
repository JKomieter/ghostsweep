"use client";

// What the user can do with a v2 deletion request: read the reply in Gmail or Outlook, send the follow-up when it's
// due, say how it ended (GhostSweep never decides that), and undo. Used by the Deletions tab and the
// account page.
import * as React from "react";
import Link from "next/link";
import { ExternalLink, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { OUTCOME_LABEL, availableOutcomes } from "@/lib/deletion-outcome";
import { followUpDue, requestLinks, type DeletionRequestState } from "@/lib/deletion-status";
import { useRequestOutcome } from "./use_request_outcome";
import FollowUpDialog from "./follow_up_dialog";

export type V2Request = DeletionRequestState & {
    id: string;
    user_service_id?: string;
    sender_email: string | null;
    thread_id: string | null;
    gmail_message_id?: string | null;
    last_reply_message_id: string | null;
};

export default function RequestActionsV2({
    request: r,
    serviceName,
    accountHref,
    compact = false,
}: {
    request: V2Request;
    serviceName: string;
    /** Link to the account's deletion steps, offered when email didn't finish the job. Omit on that page. */
    accountHref?: string;
    compact?: boolean;
}) {
    const [followUpOpen, setFollowUpOpen] = React.useState(false);
    const { setOutcome, undo } = useRequestOutcome();
    const outcomes = availableOutcomes(r.status);
    const links = requestLinks(r);
    const replyUrl = links.reply ?? links.sent;
    const pending = setOutcome.isPending || undo.isPending;
    const size = compact ? "h-7 px-2 text-xs" : "h-8 text-xs";

    return (
        <div className="space-y-2">
            {r.status === "received" && r.last_reply_snippet && (
                <blockquote className="border-l-2 border-foreground/15 pl-2 text-xs italic text-foreground/65 whitespace-normal">
                    &ldquo;{r.last_reply_snippet}&rdquo;
                </blockquote>
            )}

            <div className={cn("flex flex-wrap gap-1.5", compact && "justify-end")}>
                {replyUrl && ["received", "needs_verification", "refused", "sent", "no_reply"].includes(r.status) && (
                    <Button size="sm" variant="outline" className={cn("gap-1", size)} asChild>
                        <a href={replyUrl} target="_blank" rel="noopener noreferrer">
                            {r.last_reply_message_id ? `Open in ${links.mailbox}` : `View in ${links.mailbox}`} <ExternalLink className="h-3 w-3" />
                        </a>
                    </Button>
                )}
                {followUpDue(r) && (
                    <Button size="sm" className={size} onClick={() => setFollowUpOpen(true)}>
                        Send follow-up
                    </Button>
                )}
                {outcomes.map((o) => (
                    <Button
                        key={o}
                        size="sm"
                        variant={o === "deleted" ? "secondary" : "ghost"}
                        className={size}
                        disabled={pending}
                        onClick={() => setOutcome.mutate({ id: r.id, outcome: o, serviceName })}
                    >
                        {setOutcome.isPending && setOutcome.variables?.id === r.id && setOutcome.variables.outcome === o ? (
                            <Spinner className="h-3 w-3" />
                        ) : (
                            OUTCOME_LABEL[o]
                        )}
                    </Button>
                ))}
                {r.previous_status && (
                    <Button
                        size="sm"
                        variant="ghost"
                        className={cn("gap-1 text-foreground/60", size)}
                        disabled={pending}
                        onClick={() => undo.mutate(r.id)}
                        title="Go back to how it was before you changed it"
                    >
                        <Undo2 className="h-3 w-3" /> Undo
                    </Button>
                )}
                {accountHref && ["no_reply", "refused", "failed"].includes(r.status) && (
                    <Button size="sm" variant="ghost" className={size} asChild>
                        <Link href={accountHref}>Other ways to delete</Link>
                    </Button>
                )}
            </div>

            {followUpOpen && (
                <FollowUpDialog
                    open={followUpOpen}
                    onOpenChange={setFollowUpOpen}
                    requestId={r.id}
                    serviceName={serviceName}
                    mailbox={links.mailbox}
                    senderEmail={r.sender_email}
                />
            )}
        </div>
    );
}

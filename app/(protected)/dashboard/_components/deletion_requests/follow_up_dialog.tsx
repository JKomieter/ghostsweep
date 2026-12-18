"use client";

// Deletion requests v2: the one follow-up, offered when a company hasn't confirmed by the legal deadline
// (or after 30 days). The user previews and can edit it; it goes in the original Gmail thread or Outlook
// conversation.
import { allowGmailSendUrl } from "@/utils/google-oauth";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/spinner";
import { allowOutlookSendUrl } from "@/utils/microsoft-oauth";

type Draft = { from: string; to: string; subject: string; body: string };

export default function FollowUpDialog({
    open,
    onOpenChange,
    requestId,
    serviceName,
    mailbox = "Gmail",
    senderEmail,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    requestId: string;
    serviceName: string;
    mailbox?: "Gmail" | "Outlook";
    senderEmail?: string | null;
}) {
    const queryClient = useQueryClient();
    const draft = useQuery<Draft>({
        queryKey: ["follow_up_draft", requestId],
        queryFn: async () => {
            const res = await fetch(`/api/deletion_requests/follow_up?id=${encodeURIComponent(requestId)}`);
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Couldn't prepare the follow-up");
            return data;
        },
        enabled: open,
        gcTime: 0,
        refetchOnWindowFocus: false,
    });

    const [body, setBody] = React.useState("");
    const seedKey = open && draft.data ? `${requestId}|${draft.dataUpdatedAt}` : null;
    const [seeded, setSeeded] = React.useState<string | null>(null);
    if (seedKey !== seeded) {
        setSeeded(seedKey);
        setBody(draft.data && seedKey ? draft.data.body : "");
    }

    const send = useMutation({
        mutationFn: async () => {
            const res = await fetch("/api/deletion_requests/follow_up", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ deletion_request_id: requestId, body }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw Object.assign(new Error(data.error || "Couldn't send the follow-up"), { code: data.code as string | undefined });
            return data as { warning?: string };
        },
        onSuccess: (data) => {
            if (data.warning) toast.warning(data.warning);
            else toast.success("Follow-up sent", { description: `It's in the same thread as your request to ${serviceName}.` });
            queryClient.invalidateQueries({ queryKey: ["deletion_requests"] });
            queryClient.invalidateQueries({ queryKey: ["account_details"] });
            onOpenChange(false);
        },
        onError: (e: Error & { code?: string }) => {
            // Outlook's permission to send was never granted or was taken back: offer to grant it again
            if (e.code === "ALLOW_OUTLOOK_SEND" && senderEmail) {
                toast.error(e.message, {
                    action: {
                        label: "Allow sending",
                        onClick: () => window.location.assign(allowOutlookSendUrl(senderEmail, window.location.pathname + window.location.search)),
                    },
                });
            } else if (e.code === "GMAIL_SEND_NOT_ALLOWED" && senderEmail) {
                toast.error(e.message, {
                    action: {
                        label: "Allow sending",
                        onClick: () => window.location.assign(allowGmailSendUrl(senderEmail, window.location.pathname + window.location.search)),
                    },
                });
            } else toast.error(e.message);
        },
    });

    return (
        <Dialog open={open} onOpenChange={(o) => !send.isPending && onOpenChange(o)}>
            <DialogContent className="sm:max-w-xl bg-background border border-foreground/10">
                <DialogHeader>
                    <DialogTitle>Follow up with {serviceName}</DialogTitle>
                    <DialogDescription>
                        {serviceName} hasn&apos;t confirmed your deletion request. Check the follow-up, then send it from your {mailbox}.
                    </DialogDescription>
                </DialogHeader>

                {draft.isPending ? (
                    <div className="flex items-center gap-2 py-6 text-sm text-foreground/60">
                        <Spinner className="h-4 w-4" /> Preparing your follow-up…
                    </div>
                ) : draft.isError ? (
                    <p className="py-4 text-sm text-red-600 dark:text-red-400">{(draft.error as Error).message}</p>
                ) : draft.data ? (
                    <div className="space-y-3">
                        <dl className="grid grid-cols-[4rem_1fr] gap-x-2 gap-y-1 text-xs">
                            <dt className="text-foreground/55">From</dt>
                            <dd className="truncate font-mono text-foreground/80">{draft.data.from}</dd>
                            <dt className="text-foreground/55">To</dt>
                            <dd className="truncate font-mono text-foreground/80">{draft.data.to}</dd>
                            <dt className="text-foreground/55">Subject</dt>
                            <dd className="truncate font-mono text-foreground/80">{draft.data.subject}</dd>
                        </dl>
                        <label htmlFor="follow-up-body" className="sr-only">Message</label>
                        <Textarea
                            id="follow-up-body"
                            value={body}
                            onChange={(e) => setBody(e.target.value)}
                            className="min-h-[240px] text-xs font-mono leading-relaxed"
                        />
                        <div className="flex justify-end gap-2">
                            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={send.isPending}>Cancel</Button>
                            <Button onClick={() => send.mutate()} disabled={send.isPending || body.trim().length < 20}>
                                {send.isPending ? <span className="flex items-center gap-2"><Spinner className="h-4 w-4" /> Sending…</span> : "Send follow-up"}
                            </Button>
                        </div>
                    </div>
                ) : null}
            </DialogContent>
        </Dialog>
    );
}

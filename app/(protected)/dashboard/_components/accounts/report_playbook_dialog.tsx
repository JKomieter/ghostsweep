"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Flag } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { PLAYBOOK_REPORT_LABELS, PLAYBOOK_REPORT_REASONS, type PlaybookReportReason } from "@/lib/playbook-reports";

type Props = {
    accountId: string;
    serviceName: string;
    reported: boolean;
};

/** "This didn't work?" link under the deletion steps. Reports from two people send the steps back to be redone. */
export default function ReportPlaybookDialog({ accountId, serviceName, reported }: Props) {
    const queryClient = useQueryClient();
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState<PlaybookReportReason | null>(null);
    const [note, setNote] = useState("");

    const report = useMutation({
        mutationFn: async () => {
            const res = await fetch(`/api/dashboard/accounts/${accountId}/playbook-report`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ reason, note: note.trim() || undefined }),
            });
            if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't send the report");
            return res.json();
        },
        onSuccess: () => {
            toast.success("Thanks, we'll recheck these steps.");
            setOpen(false);
            queryClient.invalidateQueries({ queryKey: ["account_details", accountId] });
        },
        onError: (e: Error) => toast.error(e.message),
    });

    if (reported) {
        return (
            <p className="flex items-center gap-1.5 text-xs text-foreground/50">
                <Flag className="h-3.5 w-3.5" />
                You reported these steps. We&apos;ll recheck them.
            </p>
        );
    }

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <button
                    type="button"
                    className="flex items-center gap-1.5 text-xs text-foreground/50 underline-offset-4 hover:text-foreground hover:underline"
                >
                    <Flag className="h-3.5 w-3.5" />
                    These steps didn&apos;t work?
                </button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>What went wrong?</DialogTitle>
                    <DialogDescription>
                        Tell us what didn&apos;t work with deleting your {serviceName} account. We&apos;ll recheck the steps for everyone.
                    </DialogDescription>
                </DialogHeader>

                <fieldset className="space-y-2">
                    <legend className="sr-only">Reason</legend>
                    {PLAYBOOK_REPORT_REASONS.map((r) => (
                        <label
                            key={r}
                            className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition ${
                                reason === r ? "border-primary bg-primary/5" : "border-foreground/10 hover:border-foreground/25"
                            }`}
                        >
                            <input
                                type="radio"
                                name="playbook-report-reason"
                                value={r}
                                checked={reason === r}
                                onChange={() => setReason(r)}
                                className="accent-primary"
                            />
                            {PLAYBOOK_REPORT_LABELS[r]}
                        </label>
                    ))}
                </fieldset>

                <Textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value.slice(0, 500))}
                    placeholder="Anything else? (optional)"
                    rows={3}
                />

                <DialogFooter>
                    <Button variant="outline" onClick={() => setOpen(false)} disabled={report.isPending}>
                        Cancel
                    </Button>
                    <Button onClick={() => report.mutate()} disabled={!reason || report.isPending}>
                        {report.isPending ? "Sending…" : "Send report"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

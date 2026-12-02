"use client";

import { useEffect, useState } from "react";
import { Check, ExternalLink, Star } from "lucide-react";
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
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const TRUSTPILOT_REVIEW_URL =
    process.env.NEXT_PUBLIC_TRUSTPILOT_REVIEW_URL ?? "https://www.trustpilot.com/evaluate/ghostsweep.com";

// Let the "Sweep complete" toast and refreshed results land before asking.
const OPEN_DELAY_MS = 6000;
// After marking accounts deleted, wait out the 10s Undo toast so the dialog doesn't cover it.
const AFTER_DELETE_DELAY_MS = 11_000;

// Fired by useMarkDeleted when accounts are marked deleted; DeletionFeedbackPrompt listens.
export const ACCOUNTS_DELETED_EVENT = "ghostsweep:accounts-deleted";

type FeedbackTrigger = "scan" | "deleted" | "menu";

const TITLES: Record<FeedbackTrigger, string> = {
    scan: "How was your scan?",
    deleted: "How's the cleanup going?",
    menu: "How are we doing?",
};

const RATING_LABELS = ["", "Not useful", "Could be better", "It was okay", "Pretty good", "Loved it"];

// Shown once after a successful scan that found something: a quick star rating and optional note
// for us, then an invitation (to everyone, whatever they rated) to review GhostSweep on Trustpilot.
export default function ScanFeedbackPrompt({ sweepId, servicesFound }: { sweepId: string | null; servicesFound: number }) {
    const [open, setOpen] = useState(false);

    // Once per account: the server decides whether this user has already answered or snoozed
    useEffect(() => {
        if (!sweepId || servicesFound <= 0) return;
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout>;
        fetch("/api/feedback")
            .then((res) => (res.ok ? res.json() : { shouldAsk: false }))
            .then(({ shouldAsk }: { shouldAsk: boolean }) => {
                if (shouldAsk && !cancelled) timer = setTimeout(() => setOpen(true), OPEN_DELAY_MS);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [sweepId, servicesFound]);

    return <FeedbackDialog trigger="scan" open={open} onOpenChange={setOpen} sweepId={sweepId} servicesFound={servicesFound} />;
}

// The second moment to ask: after someone has cleaned up a few accounts, when GhostSweep has
// actually done something for them. The server checks the deleted count and the once-per-account rule.
export function DeletionFeedbackPrompt() {
    const [open, setOpen] = useState(false);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        let cancelled = false;
        const onDeleted = () => {
            clearTimeout(timer);
            fetch("/api/feedback?moment=deleted")
                .then((res) => (res.ok ? res.json() : { shouldAsk: false }))
                .then(({ shouldAsk }: { shouldAsk: boolean }) => {
                    if (shouldAsk && !cancelled) timer = setTimeout(() => setOpen(true), AFTER_DELETE_DELAY_MS);
                })
                .catch(() => {});
        };
        window.addEventListener(ACCOUNTS_DELETED_EVENT, onDeleted);
        return () => {
            cancelled = true;
            clearTimeout(timer);
            window.removeEventListener(ACCOUNTS_DELETED_EVENT, onDeleted);
        };
    }, []);

    return <FeedbackDialog trigger="deleted" open={open} onOpenChange={setOpen} />;
}

// The rating dialog itself. "scan" and "deleted" open on their own, so closing them unrated
// snoozes the prompt; "menu" is the user asking, so closing it is just closing.
export function FeedbackDialog({
    trigger,
    open,
    onOpenChange,
    sweepId = null,
    servicesFound = 0,
}: {
    trigger: FeedbackTrigger;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    sweepId?: string | null;
    servicesFound?: number;
}) {
    const isAutoPrompt = trigger !== "menu";
    const [step, setStep] = useState<"rate" | "thanks">("rate");
    const [rating, setRating] = useState(0);
    const [hovered, setHovered] = useState(0);
    const [note, setNote] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [copied, setCopied] = useState(false);

    // Start fresh each time it opens, so a second visit from the menu isn't stuck on "thanks"
    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        if (open) {
            setStep("rate");
            setRating(0);
            setHovered(0);
            setNote("");
            setCopied(false);
        }
    }

    const close = (nextOpen: boolean) => {
        if (nextOpen) return;
        // Closing an automatic prompt before rating counts as "not now"; after rating the server
        // has marked it done. Opened from the menu, closing is just closing.
        if (step === "rate" && isAutoPrompt) {
            fetch("/api/feedback", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ dismissed: true }),
            }).catch(() => {});
        }
        onOpenChange(false);
    };

    const submit = async () => {
        if (!rating) return;
        setSubmitting(true);
        try {
            const res = await fetch("/api/feedback", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ rating, note, sweepId, source: trigger }),
            });
            if (!res.ok) throw new Error("Failed to send feedback");
            setStep("thanks");
        } catch {
            toast.error("Couldn't send your feedback", { description: "Please try again in a moment." });
        } finally {
            setSubmitting(false);
        }
    };

    const copyNote = async () => {
        try {
            await navigator.clipboard.writeText(note.trim());
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // Clipboard blocked; they can still type it on Trustpilot
        }
    };

    const shown = hovered || rating;
    const hasNote = note.trim().length > 0;

    return (
        <Dialog open={open} onOpenChange={close}>
            <DialogContent className="sm:max-w-md">
                {step === "rate" ? (
                    <>
                        <DialogHeader>
                            <DialogTitle>{TITLES[trigger]}</DialogTitle>
                            <DialogDescription>
                                {trigger === "scan" &&
                                    `We found ${servicesFound.toLocaleString("en-US")} account${servicesFound === 1 ? "" : "s"} tied to your inbox. `}
                                Your feedback helps us make GhostSweep better.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="space-y-4">
                            <div className="flex flex-col items-center gap-2">
                                <div role="radiogroup" aria-label={trigger === "scan" ? "Rate your scan" : "Rate GhostSweep"} className="flex gap-1" onMouseLeave={() => setHovered(0)}>
                                    {[1, 2, 3, 4, 5].map((value) => (
                                        <button
                                            key={value}
                                            type="button"
                                            role="radio"
                                            aria-checked={rating === value}
                                            aria-label={`${value} star${value === 1 ? "" : "s"}`}
                                            onClick={() => setRating(value)}
                                            onMouseEnter={() => setHovered(value)}
                                            className="rounded-md p-1 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            <Star
                                                className={cn(
                                                    "h-8 w-8 transition-colors",
                                                    value <= shown ? "fill-amber-400 text-amber-400" : "text-foreground/20",
                                                )}
                                            />
                                        </button>
                                    ))}
                                </div>
                                <p className="h-4 text-xs text-muted-foreground">{RATING_LABELS[shown]}</p>
                            </div>

                            <Textarea
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                maxLength={2000}
                                rows={3}
                                placeholder={
                                    rating && rating <= 3
                                        ? "What could we do better? (optional)"
                                        : "Anything you'd like to tell us? (optional)"
                                }
                            />
                        </div>

                        <DialogFooter>
                            <Button variant="ghost" onClick={() => close(false)} className="text-muted-foreground">
                                Not now
                            </Button>
                            <Button onClick={submit} disabled={!rating || submitting}>
                                {submitting ? "Sending…" : "Send feedback"}
                            </Button>
                        </DialogFooter>
                    </>
                ) : (
                    <>
                        <DialogHeader>
                            <DialogTitle>Thanks for the feedback!</DialogTitle>
                            <DialogDescription>
                                {rating <= 3
                                    ? "We read every response and will use yours to improve. "
                                    : "Glad it helped. "}
                                If you have a minute, a public review on Trustpilot helps other people find GhostSweep.
                            </DialogDescription>
                        </DialogHeader>

                        {hasNote && (
                            <div className="space-y-2">
                                <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-foreground/80 whitespace-pre-wrap">
                                    {note.trim()}
                                </div>
                                <Button size="sm" variant="outline" onClick={copyNote}>
                                    {copied ? <Check className="mr-1.5 h-3.5 w-3.5" /> : null}
                                    {copied ? "Copied" : "Copy your note to paste on Trustpilot"}
                                </Button>
                            </div>
                        )}

                        <DialogFooter>
                            <Button variant="ghost" onClick={() => onOpenChange(false)} className="text-muted-foreground">
                                Close
                            </Button>
                            <Button asChild>
                                <a href={TRUSTPILOT_REVIEW_URL} target="_blank" rel="noopener noreferrer" onClick={() => onOpenChange(false)}>
                                    Review on Trustpilot <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                                </a>
                            </Button>
                        </DialogFooter>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

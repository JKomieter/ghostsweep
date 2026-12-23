"use client"

import { useState } from "react";
import { Check, Copy, Link, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { useQuery } from "@tanstack/react-query";

export default function ReferralShareCta() {
    const [isCopied, setIsCopied] = useState(false);

    const { data, status, refetch } = useQuery({
        queryKey: ['referralCode'],
        queryFn: async () => {
            const response = await fetch('/api/referral-code');
            if (!response.ok) {
                throw new Error('Failed to fetch referral code');
            }
            return response.json();
        },
        staleTime: 5 * 60 * 1000, // 5 minutes
    })

    const referralCode = data?.referral_code ?? "";
    const isReady = status === "success" && Boolean(referralCode);
    const isPending = status === "pending";
    const isError = status === "error" || (status === "success" && !referralCode);

    const displayLink = isReady
        ? `ghostsweep.com/login?ref=${referralCode}`
        : "ghostsweep.com/login";
    const shareLink = isReady
        ? `https://ghostsweep.com/login?ref=${referralCode}`
        : "https://ghostsweep.com/login";
    const shareMessage = isReady
        ? `Yo! I've been using GhostSweep to find my forgotten accounts and hidden subscriptions. Use my link to get 50% off your first payment: https://ghostsweep.com/login?ref=${referralCode}`
        : "Yo! I've been using GhostSweep to find my forgotten accounts and hidden subscriptions. Use this link to get 50% off your first payment: https://ghostsweep.com/login";

    const handleCopy = async () => {
        if (!isReady) {
            return;
        }

        try {
            await navigator.clipboard.writeText(shareMessage);
            setIsCopied(true);
        } catch {
            setIsCopied(false);
        }
    };

    const handleShare = async () => {
        if (!isReady) {
            return;
        }

        if (navigator.share) {
            try {
                await navigator.share({
                    title: "GhostSweep",
                    text: shareMessage,
                    url: shareLink,
                });
            } catch {
                // Ignore share dismissal errors
            }
            return;
        }

        await handleCopy();
    };

    return (
        <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
                <p className="font-medium text-foreground">Invite friends. Get a free month.</p>
                <p className="text-sm text-foreground/60">
                    Get a month free for every friend who upgrades. They get 50% off too.
                </p>
            </div>
            <Dialog
                onOpenChange={(open) => {
                    if (!open) {
                        setIsCopied(false);
                    }
                }}
            >
                <DialogTrigger asChild>
                    <Button variant="outline" className="w-full bg-card sm:w-auto">
                        Refer &amp; earn
                    </Button>
                </DialogTrigger>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Invite friends, earn free months</DialogTitle>
                        <DialogDescription>
                            Each friend who upgrades using your link earns you a free month. They&apos;ll also get 50% off their first payment.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                        {isPending && (
                            <p className="text-sm text-foreground/55">
                                Fetching your personal invite link…
                            </p>
                        )}
                        {isError && (
                            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-400">
                                We couldn&apos;t load your referral link yet. Try again in a moment.
                                <div className="mt-2">
                                    <Button variant="outline" size="sm" className="bg-card" onClick={() => refetch()}>
                                        Try again
                                    </Button>
                                </div>
                            </div>
                        )}
                        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-sm text-foreground">
                            <Link className="size-4 shrink-0 text-foreground/45" />
                            <span className="break-all">{displayLink}</span>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm leading-relaxed text-foreground/60">
                            {shareMessage}
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Button onClick={handleCopy} disabled={!isReady}>
                                {isCopied ? (
                                    <>
                                        <Check />
                                        Copied
                                    </>
                                ) : (
                                    <>
                                        <Copy />
                                        Copy link
                                    </>
                                )}
                            </Button>
                            <Button variant="outline" onClick={handleShare} disabled={!isReady}>
                                <Share2 />
                                Share
                            </Button>
                        </div>
                        <p className="text-xs text-foreground/50">
                            On your phone, Share opens the share sheet.
                        </p>
                    </div>
                </DialogContent>
            </Dialog>
        </section>
    );
}

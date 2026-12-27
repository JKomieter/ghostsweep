"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CreditCard } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { PaymentProblem } from "@/lib/payment-problem";

function money(p: PaymentProblem) {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: p.currency }).format(p.amount);
}

export function PaymentFailedNotice({ problem }: { problem: PaymentProblem }) {
    const [opening, setOpening] = useState(false);

    const updateCard = async () => {
        setOpening(true);
        try {
            const res = await fetch("/api/stripe/customer_portal_session", { method: "POST" });
            if (!res.ok) throw new Error("Failed to create billing portal session");
            window.location.href = (await res.json()).url;
        } catch {
            toast.error("Couldn't open the billing page. Please try again.");
            setOpening(false);
        }
    };

    const retry = problem.retryAt
        ? new Date(problem.retryAt).toLocaleDateString(undefined, { day: "numeric", month: "long" })
        : null;

    return (
        <div role="alert" className="border-b border-amber-500/30 bg-amber-500/10">
            <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-8 xl:px-0">
                <div className="flex min-w-0 items-start gap-3">
                    <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-amber-800 dark:text-amber-300" aria-hidden />
                    <p className="text-sm text-foreground/75">
                        <span className="font-medium text-foreground">Your {money(problem)} payment didn&apos;t go through.</span>{" "}
                        {retry
                            ? `Update your card to keep your plan. We'll try it again on ${retry}.`
                            : "Pay it now to keep your plan, and update your card for next time."}
                    </p>
                </div>
                <div className="flex shrink-0 gap-2">
                    {problem.payUrl && (
                        <Button asChild size="sm" variant={retry ? "outline" : "default"}>
                            <a href={problem.payUrl}>Pay now</a>
                        </Button>
                    )}
                    <Button size="sm" variant={retry || !problem.payUrl ? "default" : "outline"} onClick={updateCard} disabled={opening}>
                        {opening ? "Opening…" : "Update card"}
                    </Button>
                </div>
            </div>
        </div>
    );
}

/** On every dashboard page while a renewal payment is failing. Goes away once Stripe has the money. */
export default function PaymentFailedBanner() {
    const { data } = useQuery<{ problem: PaymentProblem | null }>({
        queryKey: ["payment-status"],
        queryFn: async () => {
            const res = await fetch("/api/stripe/payment_status");
            if (!res.ok) throw new Error("Failed to check payment");
            return res.json();
        },
        staleTime: 10 * 60_000,
        retry: false,
    });
    return data?.problem ? <PaymentFailedNotice problem={data.problem} /> : null;
}

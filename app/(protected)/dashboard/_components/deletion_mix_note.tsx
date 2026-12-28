"use client";

import { useQuery } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { deletionMixText, type DeletionMix } from "@/lib/deletion-mix";
import { cn } from "@/lib/utils";

/** What we can and can't delete for this user, shown wherever a plan is sold. Nothing until it's known. */
export default function DeletionMixNote({ className, busterRequests }: { className?: string; busterRequests?: number }) {
    const { data } = useQuery<{ deletionMix?: DeletionMix }>({
        queryKey: ["dashboard-overview"],
        queryFn: async () => {
            const res = await fetch("/api/dashboard/overview");
            if (!res.ok) throw new Error("Failed to fetch overview");
            return res.json();
        },
    });
    const text = deletionMixText(data?.deletionMix, busterRequests);
    if (!text) return null;

    return (
        <div className={cn("flex items-start gap-3 rounded-lg border border-foreground/10 bg-foreground/[0.03] p-4 text-sm", className)}>
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <div className="space-y-1">
                <p className="font-medium text-foreground">{text.title}</p>
                <p className="leading-relaxed text-foreground/60">{text.body}</p>
            </div>
        </div>
    );
}

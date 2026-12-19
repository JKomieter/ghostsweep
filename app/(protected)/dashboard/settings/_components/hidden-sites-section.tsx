"use client";

// Sites the user marked "This is my site" or "Not mine" (user_excluded_domains). They stay off the
// account list in every scan and import until the user undoes it here.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EyeOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type Hidden = { domain: string; reason: "not_mine" | "my_site"; created_at: string };

const REASON_LABEL: Record<Hidden["reason"], string> = {
    my_site: "Your site",
    not_mine: "Not yours",
};

export default function HiddenSitesSection() {
    const queryClient = useQueryClient();
    const { data, isLoading } = useQuery<{ domains: Hidden[] }>({
        queryKey: ["excluded_domains"],
        queryFn: async () => {
            const res = await fetch("/api/excluded_domains");
            if (!res.ok) throw new Error("Couldn't load hidden sites");
            return res.json();
        },
    });

    const undo = useMutation({
        mutationFn: async (domain: string) => {
            const res = await fetch(`/api/excluded_domains?domain=${encodeURIComponent(domain)}`, { method: "DELETE" });
            if (!res.ok) throw new Error("Couldn't undo that");
        },
        onSuccess: (_, domain) => {
            toast.success(`${domain} can show up again`, { description: "It comes back on your next scan or import if we find it." });
            queryClient.invalidateQueries({ queryKey: ["excluded_domains"] });
        },
        onError: (e: Error) => toast.error(e.message),
    });

    const domains = data?.domains ?? [];
    if (!isLoading && domains.length === 0) return null;

    return (
        <div id="hidden-sites" className="rounded-xl border p-6 border-foreground/10 bg-card scroll-mt-20">
            <div className="flex items-start gap-3 mb-4">
                <div className="p-2 rounded-lg bg-foreground/5">
                    <EyeOff className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
                </div>
                <div>
                    <h2 className="text-lg font-semibold text-foreground">Hidden sites</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">Sites you run and logins that aren&apos;t yours. They never show up as accounts.</p>
                </div>
            </div>
            {isLoading ? (
                <Skeleton className="h-10 w-full bg-foreground/10" />
            ) : (
                <ul className="space-y-2">
                    {domains.map((d) => (
                        <li key={d.domain} className="flex items-center justify-between gap-3 p-3 rounded-lg bg-background/40 border border-foreground/10">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-foreground">{d.domain}</p>
                                <p className="text-xs text-muted-foreground">{REASON_LABEL[d.reason]}</p>
                            </div>
                            <Button size="sm" variant="ghost" disabled={undo.isPending} onClick={() => undo.mutate(d.domain)}>
                                Undo
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

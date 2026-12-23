"use client";

// Sites the user marked "This is my site" or "Not mine" (user_excluded_domains). They stay off the
// account list in every scan and import until the user undoes it here.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EyeOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Panel } from "@/components/app/surface";
import { SettingsRow } from "./settings-rows";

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
        <Panel
            id="hidden-sites"
            className="scroll-mt-20"
            title="Hidden sites"
            description="Sites you run and logins that aren't yours. They never show up as accounts."
            flush
        >
            {isLoading ? (
                <div className="px-5 py-4 sm:px-6">
                    <Skeleton className="h-10 w-full bg-foreground/10" />
                </div>
            ) : (
                <ul className="divide-y divide-border">
                    {domains.map((d) => (
                        <li key={d.domain}>
                            <SettingsRow
                                inline
                                icon={<EyeOff className="h-4 w-4" />}
                                title={<span className="block truncate">{d.domain}</span>}
                                description={REASON_LABEL[d.reason]}
                                trailing={
                                    <Button size="sm" variant="ghost" disabled={undo.isPending} onClick={() => undo.mutate(d.domain)}>
                                        Undo
                                    </Button>
                                }
                            />
                        </li>
                    ))}
                </ul>
            )}
        </Panel>
    );
}

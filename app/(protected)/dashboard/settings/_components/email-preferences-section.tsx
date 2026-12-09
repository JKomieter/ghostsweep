"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

type Prefs = { notifications: boolean; instantAlerts: boolean; digest: boolean; marketing: boolean };
type Change = Partial<Prefs> | { unsubscribeAll: true };

const ROWS: { key: keyof Prefs; title: string; desc: string; parent?: keyof Prefs }[] = [
    {
        key: "digest",
        title: "Weekly digest",
        desc: "One email a week with everything new: accounts found, breaches, deletion replies and money found. Skipped when nothing changed.",
    },
    {
        key: "notifications",
        title: "Alerts",
        desc: "Emails about your account between digests, like referral rewards.",
    },
    {
        key: "instantAlerts",
        title: "Instant alerts for urgent things",
        desc: "Straight away, not in the digest: a new breach, or a gift card expiring within 7 days.",
        parent: "notifications",
    },
    {
        key: "marketing",
        title: "Tips and product updates",
        desc: "Getting-started tips, new features and occasional offers.",
    },
];

// Settings card for email preferences. Matches the page's SettingsSection markup.
// id="email" so email footers can link straight here (/dashboard/settings#email).
export default function EmailPreferencesSection() {
    const queryClient = useQueryClient();

    const { data, isLoading } = useQuery<Prefs>({
        queryKey: ["email-preferences"],
        queryFn: async () => {
            const res = await fetch("/api/account/email-preferences");
            if (!res.ok) throw new Error("Failed to load email settings");
            return res.json();
        },
    });

    const mutation = useMutation({
        mutationFn: async (change: Change) => {
            const res = await fetch("/api/account/email-preferences", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(change),
            });
            if (!res.ok) throw new Error("Failed to save email settings");
            return (await res.json()) as Prefs;
        },
        onSuccess: (prefs, change) => {
            queryClient.setQueryData(["email-preferences"], prefs);
            toast.success("unsubscribeAll" in change ? "You're unsubscribed from all non-essential emails" : "Email settings saved");
        },
        onError: () => toast.error("Couldn't save your email settings. Please try again."),
    });

    // Show the change straight away while it saves
    const pending = mutation.isPending ? mutation.variables : undefined;
    const shown: Prefs | undefined = data && {
        ...data,
        ...(pending && "unsubscribeAll" in pending
            ? { notifications: false, instantAlerts: false, digest: false, marketing: false }
            : pending),
    };
    const allOff = !!shown && !shown.notifications && !shown.instantAlerts && !shown.digest && !shown.marketing;

    return (
        <div id="email" className="rounded-xl border p-6 border-foreground/10 bg-card scroll-mt-20">
            <div className="flex items-start gap-3 mb-4">
                <div className="p-2 rounded-lg bg-foreground/5">
                    <Mail className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
                </div>
                <div>
                    <h2 className="text-lg font-semibold text-foreground">Emails</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">Choose what GhostSweep emails you about</p>
                </div>
            </div>

            <div className="space-y-3">
                {ROWS.map((row) => {
                    const parentOff = row.parent && shown ? !shown[row.parent] : false;
                    return (
                        <div
                            key={row.key}
                            className={`flex items-center justify-between gap-4 p-3 rounded-lg bg-background/40 border border-foreground/10 ${row.parent ? "ml-6" : ""}`}
                        >
                            <div>
                                <p className="text-sm font-medium text-foreground">{row.title}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">{row.desc}</p>
                            </div>
                            {isLoading || !shown ? (
                                <Skeleton className="h-5 w-9 rounded-full bg-foreground/10" />
                            ) : (
                                <Switch
                                    checked={shown[row.key] && !parentOff}
                                    disabled={mutation.isPending || parentOff}
                                    onCheckedChange={(checked) => mutation.mutate({ [row.key]: checked })}
                                    aria-label={row.title}
                                />
                            )}
                        </div>
                    );
                })}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <p className="text-xs text-muted-foreground">
                        Sign-in, billing and security emails, and the results of a scan you start, are always sent.
                        We never send more than one of the emails above a day, or three a week.
                    </p>
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={!shown || allOff || mutation.isPending}
                        onClick={() => mutation.mutate({ unsubscribeAll: true })}
                    >
                        Unsubscribe from all non-essential emails
                    </Button>
                </div>
            </div>
        </div>
    );
}

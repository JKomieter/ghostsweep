"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/app/surface";
import { PanelFooter, RowGroup, SettingsRow } from "./settings-rows";

type Prefs = { notifications: boolean; instantAlerts: boolean; digest: boolean; marketing: boolean };
type Change = Partial<Prefs> | { unsubscribeAll: true };

const ROWS: { key: keyof Prefs; title: string; desc: string; parent?: keyof Prefs }[] = [
    {
        key: "digest",
        title: "Monthly report",
        desc: "On Pro, one email a month with what changed in your footprint. Skipped when nothing changed.",
    },
    {
        key: "notifications",
        title: "Alerts",
        desc: "Emails about your account, like a reminder to reconnect your inbox.",
    },
    {
        key: "instantAlerts",
        title: "Instant alerts for urgent things",
        desc: "Sent straight away: a new breach, or a gift card expiring within 7 days.",
        parent: "notifications",
    },
    {
        key: "marketing",
        title: "Tips and product updates",
        desc: "Getting-started tips, new features and occasional offers.",
    },
];

// Settings panel for email preferences: one switch row per kind of email.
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
        <Panel
            id="email"
            className="scroll-mt-20"
            title="Emails"
            description="Choose what GhostSweep emails you about. Apart from scan results and security notices, we send at most one email a week."
            flush
        >
            <RowGroup>
                {ROWS.map((row) => {
                    const parentOff = row.parent && shown ? !shown[row.parent] : false;
                    return (
                        <SettingsRow
                            key={row.key}
                            inline
                            indent={!!row.parent}
                            title={row.title}
                            description={row.desc}
                            trailing={
                                isLoading || !shown ? (
                                    <Skeleton className="h-5 w-9 rounded-full bg-foreground/10" />
                                ) : (
                                    <Switch
                                        checked={shown[row.key] && !parentOff}
                                        disabled={mutation.isPending || parentOff}
                                        onCheckedChange={(checked) => mutation.mutate({ [row.key]: checked })}
                                        aria-label={row.title}
                                    />
                                )
                            }
                        />
                    );
                })}
            </RowGroup>
            <PanelFooter className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <p className="text-xs leading-relaxed text-foreground/55">
                    Sign-in, billing and security emails, and the results of a scan you start, are always sent.
                    We never send more than one of the emails above a day, or three a week.
                </p>
                <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    disabled={!shown || allOff || mutation.isPending}
                    onClick={() => mutation.mutate({ unsubscribeAll: true })}
                >
                    Unsubscribe from all non-essential emails
                </Button>
            </PanelFooter>
        </Panel>
    );
}

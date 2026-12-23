"use client";

import { useQuery } from "@tanstack/react-query";
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetDescription,
} from "@/components/ui/sheet";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { formatDate } from "@/utils/format_date";
import { Pill, type PillTone } from "@/components/app/surface";
import type { Breach } from "@/types";
import type { UserBreachDetailsQueryResult } from "@/queryTypes";

interface BreachDetailsSheetProps {
    open: boolean;
    onOpenChangeAction: (open: boolean) => void;
    userBreachId: string | null;
}

function severityBadge(breach: Breach): { label: string; tone: PillTone } {
    const pwn = breach.pwn_count ?? 0;
    const sensitive = breach.is_sensitive ?? false;

    if (sensitive || pwn > 10_000_000) {
        return { label: "High", tone: "danger" };
    }

    if (pwn > 100_000) {
        return { label: "Medium", tone: "warning" };
    }

    return { label: "Low", tone: "neutral" };
}

export function BreachDetailsSheet({
    open,
    onOpenChangeAction,
    userBreachId,
}: BreachDetailsSheetProps) {
    const { data, isLoading, error } = useQuery<UserBreachDetailsQueryResult>({
        queryKey: ["user_breach_details", userBreachId],
        enabled: open && !!userBreachId,
        queryFn: async () => {
            if (!userBreachId) throw new Error("No breachId provided");
            const res = await fetch(`/api/user_breaches/${userBreachId}`);
            if (!res.ok) throw new Error("Failed to load breach details");
            return res.json();
        },
        staleTime: 60_000,
    });

    const breach = data?.userBreach?.breach ?? null;
    const service = data?.userBreach?.service ?? null;

    const severity = breach ? severityBadge(breach) : null;

    const serviceName = service?.name || breach?.name || "Unknown service";
    const facts: { label: string; value: React.ReactNode }[] = [];
    if (breach) {
        if (severity) facts.push({ label: "Severity", value: <Pill tone={severity.tone}>{severity.label}</Pill> });
        if (breach.breach_date) facts.push({ label: "Breach date", value: formatDate(breach.breach_date) });
        if (breach.pwn_count && breach.pwn_count > 0) {
            facts.push({ label: "Accounts affected", value: <span className="tabular-nums">~{breach.pwn_count.toLocaleString()}</span> });
        }
        if (data?.userBreach?.email) facts.push({ label: "Your email", value: data.userBreach.email });
    }

    return (
        <Sheet open={open} onOpenChange={onOpenChangeAction}>
            <SheetContent className="w-full overflow-y-auto border-l border-border bg-background px-0 text-sm sm:max-w-xl">
                <SheetHeader className="space-y-2 border-b border-border px-6 pb-6 pt-8">
                    <SheetTitle className="flex flex-col gap-2">
                        <span className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">
                            Breach details
                        </span>
                        <span className="text-2xl font-semibold tracking-tight text-foreground">
                            {service?.name || breach?.raw?.title || "Service breach"}
                        </span>
                    </SheetTitle>
                    <SheetDescription className="text-sm text-foreground/55">
                        What was exposed and when, based on the public breach record.
                    </SheetDescription>
                </SheetHeader>

                {/* Loading / error states */}
                {isLoading && (
                    <SkeletonGroup label="Loading breach details" className="space-y-6 px-6 py-6">
                        <div className="flex items-center gap-3">
                            <Skeleton className="h-10 w-10 rounded-lg" />
                            <div className="flex-1 space-y-2">
                                <Skeleton className="h-4 w-40" />
                                <Skeleton className="h-3 w-24" />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Skeleton className="h-3 w-28" />
                            <div className="flex flex-wrap gap-2">
                                {["w-16", "w-24", "w-20", "w-14", "w-28"].map((w, i) => (
                                    <Skeleton key={i} className={`h-6 ${w} rounded-full`} />
                                ))}
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Skeleton className="h-3.5 w-full" />
                            <Skeleton className="h-3.5 w-11/12" />
                            <Skeleton className="h-3.5 w-3/4" />
                        </div>
                    </SkeletonGroup>
                )}

                {error && !isLoading && (
                    <p className="px-6 py-6 text-sm text-red-600 dark:text-red-400">
                        Couldn&apos;t load breach details. Please try again.
                    </p>
                )}

                {/* Empty state */}
                {!isLoading && !error && (!breach || !service) && (
                    <p className="px-6 py-6 text-sm text-foreground/55">
                        No breach details found for this record.
                    </p>
                )}

                {/* Content */}
                {!isLoading && !error && breach && service && (
                    <div className="space-y-8 px-6 py-6">
                        {/* Top summary */}
                        <div className="overflow-hidden rounded-xl border border-border bg-card">
                            <div className="flex items-baseline justify-between gap-3 border-b border-border px-5 py-3.5">
                                <span className="truncate font-medium text-foreground">{serviceName}</span>
                                {service.domain && (
                                    <span className="shrink-0 text-sm text-foreground/50">{service.domain}</span>
                                )}
                            </div>
                            {facts.length > 0 && (
                                <dl className="divide-y divide-border">
                                    {facts.map((f) => (
                                        <div key={f.label} className="flex items-center justify-between gap-6 px-5 py-3">
                                            <dt className="text-sm text-foreground/55">{f.label}</dt>
                                            <dd className="min-w-0 truncate text-right text-sm font-medium text-foreground">{f.value}</dd>
                                        </div>
                                    ))}
                                </dl>
                            )}
                        </div>

                        {/* Data exposed */}
                        <div className="space-y-3">
                            <h3 className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Data exposed</h3>
                            {breach.data_classes && breach.data_classes.length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                    {breach.data_classes.map((dc) => (
                                        <Pill key={dc}>{dc}</Pill>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-sm text-foreground/55">
                                    The breach record did not specify exact data types.
                                </p>
                            )}
                        </div>

                        {/* Description */}
                        <div className="space-y-3">
                            <h3 className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">What happened</h3>
                            <div className="max-h-56 overflow-auto rounded-lg border border-border bg-card p-4">
                                <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/65">
                                    {breach.description
                                        ? String(breach.description)
                                        : "No public incident description was provided for this breach."}
                                </p>
                            </div>
                        </div>

                        {/* What to do */}
                        <div className="space-y-3">
                            <h3 className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">What to do</h3>
                            <ol className="space-y-3">
                                {[
                                    `Change your password on ${service?.name || breach.domain || "this service"}${data?.userBreach?.email ? ` (the account for ${data.userBreach.email})` : ""}.`,
                                    "If you used the same password anywhere else, change it there too.",
                                    "Turn on two-factor authentication if the service offers it.",
                                    "If you don't use the account any more, delete it from its account page.",
                                ].map((step, i) => (
                                    <li key={i} className="flex items-start gap-3 text-sm leading-relaxed text-foreground/75">
                                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-foreground/[0.05] text-xs font-medium tabular-nums text-foreground/60">
                                            {i + 1}
                                        </span>
                                        <span className="pt-0.5">{step}</span>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </div>
                )}
            </SheetContent>
        </Sheet>
    );
}

import { breachCountLabel, type BreachCheckStatus } from "@/lib/breaches";

interface AccountsMetricsProps {
    totalCount: number;
    /** null when breaches couldn't be loaded */
    breachedCount: number | null;
    breachCheck?: BreachCheckStatus | null;
    unusedCount: number;
    deletedCount: number;
    isLoading: boolean;
}

export default function AccountsMetrics({
    totalCount,
    breachedCount,
    breachCheck,
    unusedCount,
}: AccountsMetricsProps) {
    // Never show 0 for a check that failed or never ran
    const breached =
        breachedCount === null
            ? "Couldn't check"
            : breachCheck
                ? breachCountLabel(breachedCount, breachCheck)
                : breachedCount;
    const metrics = [
        {
            label: "Accounts",
            value: totalCount,
        },
        {
            label: "Breached",
            value: breached,
            color: "text-red-600 dark:text-red-400",
        },
        {
            label: "Unused",
            value: unusedCount,
            color: "text-amber-700 dark:text-amber-400",
        },
    ];

    return (
        <div className="grid grid-cols-3 gap-4">
            {metrics.map((metric) => (
                <div key={metric.label} className="rounded-lg border border-foreground/10 bg-card p-4 hover:bg-foreground/[0.03]">
                    <span className="text-xs font-medium text-foreground/55">
                        {metric.label}
                    </span>
                    <div className={`${typeof metric.value === "number" ? "text-2xl font-mono" : "text-sm pt-2"} font-medium tabular-nums ${metric.color || "text-foreground"}`}>
                        {metric.value}
                    </div>
                </div>
            ))}
        </div>
    );
}
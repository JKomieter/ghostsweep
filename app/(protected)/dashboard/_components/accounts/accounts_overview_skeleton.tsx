import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton"

/** Placeholder for the Privacy Score panel while account data loads (same shape as AccountsOverview). */
export default function AccountsOverviewSkeleton() {
    return (
        <SkeletonGroup
            label="Loading account summary"
            className="grid overflow-hidden rounded-xl border border-border bg-card lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
        >
            <div className="flex items-center gap-6 border-b border-border p-6 sm:p-8 lg:border-b-0 lg:border-r">
                <Skeleton className="h-36 w-36 shrink-0 rounded-full" />
                <div className="flex-1 space-y-3">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-6 w-20" />
                    <Skeleton className="h-3 w-full max-w-[220px]" />
                </div>
            </div>
            <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
                {["Accounts", "Breached", "Unused", "Deleting"].map((label) => (
                    <div key={label} className="space-y-6 bg-card p-5 sm:p-6">
                        <Skeleton className="h-3 w-16" />
                        <Skeleton className="h-8 w-14" />
                    </div>
                ))}
            </div>
        </SkeletonGroup>
    )
}

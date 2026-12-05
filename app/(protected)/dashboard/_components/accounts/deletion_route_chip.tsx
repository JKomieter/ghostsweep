import { Globe, ListChecks, Mail, Send } from "lucide-react";
import { DELETION_ROUTE_LABELS, type DeletionRoute } from "@/lib/deletion-route";

const STYLE: Record<DeletionRoute, { className: string; Icon: typeof Send }> = {
    send: { className: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", Icon: Send },
    website: { className: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-400", Icon: Globe },
    email_yourself: { className: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400", Icon: Mail },
    steps: { className: "border-foreground/15 bg-foreground/5 text-foreground/60", Icon: ListChecks },
};

/** Small label saying how this account gets deleted. */
export default function DeletionRouteChip({ route, className = "" }: { route: DeletionRoute; className?: string }) {
    const { className: tone, Icon } = STYLE[route];
    return (
        <span
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${tone} ${className}`}
            title={DELETION_ROUTE_LABELS[route].title}
        >
            <Icon className="h-3 w-3" />
            {DELETION_ROUTE_LABELS[route].short}
        </span>
    );
}

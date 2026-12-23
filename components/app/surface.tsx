/**
 * Shared building blocks for app pages, so every screen reads as one product:
 * paper background, white panels with hairline borders, quiet labels, one accent.
 * Use these instead of hand-rolled cards on new or redesigned pages.
 */
import type { ReactNode } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** Page width + padding. `narrow` for detail and settings pages. */
export function PageShell({ children, narrow, className }: { children: ReactNode; narrow?: boolean; className?: string }) {
    return (
        <div className="min-h-[calc(100vh-3.5rem)] p-4 md:p-8">
            <div className={cx("mx-auto space-y-8 pb-24", narrow ? "max-w-4xl" : "max-w-6xl", className)}>{children}</div>
        </div>
    );
}

/** Large page title with an optional one-line summary and actions on the right. */
export function PageHeader({
    title,
    description,
    eyebrow,
    actions,
}: {
    title: ReactNode;
    description?: ReactNode;
    eyebrow?: ReactNode;
    actions?: ReactNode;
}) {
    return (
        <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 space-y-2">
                {eyebrow && <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">{eyebrow}</p>}
                <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{title}</h1>
                {description && <p className="max-w-2xl text-base text-foreground/60">{description}</p>}
            </div>
            {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
    );
}

/** A white panel. Give it a title for a header row; `flush` drops body padding (for lists). */
export function Panel({
    title,
    description,
    action,
    children,
    flush,
    tone = "default",
    className,
    id,
}: {
    title?: ReactNode;
    description?: ReactNode;
    action?: ReactNode;
    children?: ReactNode;
    flush?: boolean;
    tone?: "default" | "danger" | "warning" | "success";
    className?: string;
    id?: string;
}) {
    const toneClass = {
        default: "border-border bg-card",
        danger: "border-red-500/25 bg-card",
        warning: "border-amber-500/30 bg-card",
        success: "border-primary/25 bg-card",
    }[tone];
    return (
        <section id={id} className={cx("overflow-hidden rounded-xl border shadow-[0_1px_2px_rgba(0,0,0,0.03)]", toneClass, className)}>
            {(title || action) && (
                <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
                    <div className="min-w-0 space-y-0.5">
                        {title && <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>}
                        {description && <p className="text-sm text-foreground/55">{description}</p>}
                    </div>
                    {action && <div className="shrink-0">{action}</div>}
                </header>
            )}
            {children !== undefined && <div className={flush ? "" : "p-5 sm:p-6"}>{children}</div>}
        </section>
    );
}

export type PillTone = "neutral" | "danger" | "warning" | "success" | "info";
const PILL_TONES: Record<PillTone, string> = {
    neutral: "bg-foreground/[0.04] text-foreground/65 ring-foreground/10",
    danger: "bg-red-500/10 text-red-700 ring-red-500/20 dark:text-red-400",
    warning: "bg-amber-500/10 text-amber-800 ring-amber-500/25 dark:text-amber-400",
    success: "bg-primary/[0.08] text-primary ring-primary/20",
    info: "bg-sky-500/10 text-sky-800 ring-sky-500/20 dark:text-sky-400",
};

/** Small rounded status label. */
export function Pill({ tone = "neutral", children, icon, className, title }: { tone?: PillTone; children: ReactNode; icon?: ReactNode; className?: string; title?: string }) {
    return (
        <span title={title} className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", PILL_TONES[tone], className)}>
            {icon}
            {children}
        </span>
    );
}

/** Label / value rows with hairlines between, like a settings list. */
export function DetailList({ items }: { items: { label: ReactNode; value: ReactNode; icon?: ReactNode }[] }) {
    return (
        <dl className="divide-y divide-border">
            {items.map((item, i) => (
                <div key={i} className="flex items-center justify-between gap-6 px-5 py-3.5 sm:px-6">
                    <dt className="flex items-center gap-2.5 text-sm text-foreground/55">
                        {item.icon && <span className="text-foreground/40">{item.icon}</span>}
                        {item.label}
                    </dt>
                    <dd className="min-w-0 truncate text-right text-sm font-medium text-foreground">{item.value}</dd>
                </div>
            ))}
        </dl>
    );
}

/** Centered message for an empty list or a failed load. */
export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: ReactNode; body?: ReactNode; action?: ReactNode }) {
    return (
        <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            {icon && <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-foreground/[0.04] text-foreground/40">{icon}</div>}
            <p className="text-base font-medium text-foreground">{title}</p>
            {body && <p className="mt-1 max-w-sm text-sm text-foreground/55">{body}</p>}
            {action && <div className="mt-5">{action}</div>}
        </div>
    );
}

/** Uppercase section label above a group of panels. */
export function SectionLabel({ children }: { children: ReactNode }) {
    return <h2 className="px-1 text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">{children}</h2>;
}

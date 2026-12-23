/**
 * Row building blocks for the settings page: hairline-separated rows inside a flush Panel,
 * like a grouped list in iOS/macOS Settings.
 */
import type { ReactNode } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** A list of rows with hairlines between them. */
export function RowGroup({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cx("divide-y divide-border", className)}>{children}</div>;
}

/** One settings row: optional leading icon, a title with quiet description, and a trailing control. */
export function SettingsRow({
    icon,
    title,
    description,
    trailing,
    indent,
    inline,
    tone = "default",
    className,
}: {
    icon?: ReactNode;
    title: ReactNode;
    description?: ReactNode;
    trailing?: ReactNode;
    indent?: boolean;
    /** Keep the trailing control beside the text on small screens too (switches, icon buttons). */
    inline?: boolean;
    tone?: "default" | "danger";
    className?: string;
}) {
    return (
        <div
            className={cx(
                "flex gap-3 px-5 py-4 sm:gap-6 sm:px-6",
                inline ? "items-center justify-between" : "flex-col sm:flex-row sm:items-center sm:justify-between",
                indent && "pl-10 sm:pl-12",
                className,
            )}
        >
            <div className="flex min-w-0 items-start gap-3">
                {icon && (
                    <span className={cx("mt-0.5 shrink-0", tone === "danger" ? "text-red-600 dark:text-red-400" : "text-foreground/40")}>
                        {icon}
                    </span>
                )}
                <div className="min-w-0">
                    <p className={cx("text-sm font-medium", tone === "danger" ? "text-red-700 dark:text-red-400" : "text-foreground")}>{title}</p>
                    {description && <div className="mt-0.5 text-sm text-foreground/55">{description}</div>}
                </div>
            </div>
            {trailing && <div className="flex shrink-0 items-center gap-2 sm:justify-end">{trailing}</div>}
        </div>
    );
}

/** Row footer inside a flush Panel, for a secondary note or a single action. */
export function PanelFooter({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cx("border-t border-border bg-foreground/[0.015] px-5 py-3.5 sm:px-6", className)}>{children}</div>;
}

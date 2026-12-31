import Image from "next/image";
import type { Testimonial } from "@/lib/testimonials";
import { cn } from "@/lib/utils";

// No hooks, so this renders in both server and client components.
// One testimonial shows as a single centered card; two or more switch to a grid.
// `compact` is for narrow containers (e.g. the billing card): smaller type, always one column.

const EXTERNAL_LINK = {
    target: "_blank",
    rel: "noopener noreferrer nofollow",
} as const;

function TitleLine({ t }: { t: Testimonial }) {
    if (!t.titleUrl) return <>{t.title}</>;

    const link = (text: string) => (
        <a
            href={t.titleUrl}
            {...EXTERNAL_LINK}
            className="text-emerald-700 dark:text-emerald-400 hover:underline underline-offset-4"
        >
            {text}
        </a>
    );

    const idx = t.titleLinkText ? t.title.indexOf(t.titleLinkText) : -1;
    if (!t.titleLinkText || idx === -1) return link(t.title);

    return (
        <>
            {t.title.slice(0, idx)}
            {link(t.titleLinkText)}
            {t.title.slice(idx + t.titleLinkText.length)}
        </>
    );
}

function TestimonialCard({ t, compact }: { t: Testimonial; compact?: boolean }) {
    return (
        <figure
            className={cn(
                "flex h-full flex-col rounded-lg border border-foreground/10 bg-card",
                compact ? "p-5" : "p-6 sm:p-8"
            )}
        >
            <span
                aria-hidden="true"
                className={cn(
                    "font-serif leading-none text-emerald-500/50 select-none",
                    compact ? "text-4xl" : "text-5xl"
                )}
            >
                &ldquo;
            </span>
            <blockquote
                className={cn(
                    "flex-1 text-foreground/85 leading-relaxed",
                    compact ? "-mt-3 text-sm" : "-mt-4 text-lg sm:text-xl font-normal"
                )}
            >
                <p>{t.quote}</p>
            </blockquote>
            <figcaption className={cn("flex items-center gap-3", compact ? "mt-4" : "mt-6")}>
                {t.avatarUrl ? (
                    <Image
                        src={t.avatarUrl}
                        alt=""
                        width={40}
                        height={40}
                        className="h-10 w-10 shrink-0 rounded-full border border-foreground/10 object-cover"
                    />
                ) : (
                    // No photo: show an initial instead of a stock face, so it never looks like the real person.
                    <span
                        aria-hidden="true"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-sm font-semibold text-emerald-700 dark:text-emerald-400 select-none"
                    >
                        {t.name.trim().charAt(0).toUpperCase()}
                    </span>
                )}
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">
                        {t.nameUrl ? (
                            <a
                                href={t.nameUrl}
                                {...EXTERNAL_LINK}
                                className="hover:underline underline-offset-4 decoration-foreground/30"
                            >
                                {t.name}
                            </a>
                        ) : (
                            t.name
                        )}
                    </p>
                    <p className="text-sm text-foreground/60">
                        <TitleLine t={t} />
                        {t.disclosure && (
                            <span className="text-xs text-foreground/60">
                                <span aria-hidden="true"> · </span>
                                <span className="sr-only">, </span>
                                {t.disclosure}
                            </span>
                        )}
                    </p>
                </div>
            </figcaption>
        </figure>
    );
}

export default function Testimonials({
    testimonials,
    compact,
    className,
}: {
    testimonials: Testimonial[];
    compact?: boolean;
    className?: string;
}) {
    if (testimonials.length === 0) return null;

    if (testimonials.length === 1 || compact) {
        return (
            <div className={cn("mx-auto w-full space-y-4", !compact && "max-w-2xl", className)}>
                {testimonials.map((t) => (
                    <TestimonialCard key={t.name} t={t} compact={compact} />
                ))}
            </div>
        );
    }

    return (
        <div
            className={cn(
                "grid gap-6 sm:grid-cols-2",
                testimonials.length >= 3 && "lg:grid-cols-3",
                className
            )}
        >
            {testimonials.map((t) => (
                <TestimonialCard key={t.name} t={t} />
            ))}
        </div>
    );
}

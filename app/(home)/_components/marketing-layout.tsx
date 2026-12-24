// Layout primitives shared by the marketing pages (homepage, pricing).
// One rhythm for every section: same width, same vertical space, a hairline between sections.
export const container = (width = "max-w-6xl") => `mx-auto w-full ${width} px-5 sm:px-8`;
export const CONTAINER = container();
export const SECTION = "border-t border-border py-20 sm:py-28 lg:py-32";
export const EYEBROW = "text-xs font-medium uppercase tracking-[0.12em] text-foreground/50";

export function SectionHeading({
    eyebrow,
    title,
    muted,
    description,
    align = "left",
    as: Heading = "h2",
}: {
    eyebrow: string;
    title: React.ReactNode;
    muted?: React.ReactNode;
    description?: React.ReactNode;
    align?: "left" | "center";
    /** h1 when the section is the page's main heading (the pricing page) */
    as?: "h1" | "h2";
}) {
    const centered = align === "center";
    return (
        <div className={`mb-12 max-w-3xl sm:mb-16 ${centered ? "mx-auto text-center" : ""}`}>
            <p className={`${EYEBROW} mb-4`}>{eyebrow}</p>
            <Heading className="text-3xl font-semibold leading-[1.1] tracking-tight text-foreground sm:text-5xl">
                {title}
                {muted && (
                    <>
                        <br className="hidden sm:block" />{" "}
                        <span className="text-foreground/40">{muted}</span>
                    </>
                )}
            </Heading>
            {description && (
                <p
                    className={`mt-5 max-w-xl text-base leading-relaxed text-foreground/60 sm:text-lg ${centered ? "mx-auto" : ""}`}
                >
                    {description}
                </p>
            )}
        </div>
    );
}

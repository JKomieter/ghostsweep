import Link from "next/link";
import { Instagram, Music2 } from "lucide-react";
import { Logo } from "@/svgs";

const LINK = "rounded-sm text-foreground/60 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

const COLUMNS: { title: string; links: { href: string; label: string; anchor?: boolean }[] }[] = [
    {
        title: "Product",
        links: [
            { href: "/how-it-works", label: "How it works" },
            { href: "/breach-check", label: "Breach checker" },
            { href: "/pricing", label: "Pricing" },
            { href: "/saymine-alternative", label: "SayMine alternative" },
            { href: "/#faq", label: "FAQ", anchor: true },
        ],
    },
    {
        title: "Company",
        links: [
            { href: "/about", label: "About" },
            { href: "/blogs", label: "Blog" },
            { href: "/security", label: "Security" },
            { href: "mailto:support@ghostsweep.com", label: "Support" },
        ],
    },
    {
        title: "Legal",
        links: [
            { href: "/privacy", label: "Privacy" },
            { href: "/terms", label: "Terms" },
        ],
    },
];

export default function SiteFooter() {
    return (
        <footer className="border-t border-border bg-foreground/[0.015]">
            <div className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-16">
                <div className="grid gap-12 md:grid-cols-[1.4fr_repeat(3,1fr)]">
                    <div>
                        <Link
                            href="/"
                            className="inline-flex items-center gap-2.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        >
                            <Logo className="h-5 w-auto text-primary" />
                            <span className="text-[15px] font-semibold tracking-tight text-foreground">GhostSweep</span>
                        </Link>
                        <p className="mt-4 max-w-xs text-sm leading-relaxed text-foreground/60">
                            Know your digital shadow.
                        </p>
                        <div className="mt-6 flex items-center gap-4 text-foreground/60">
                            <Link
                                href="https://www.instagram.com/ghost_sweep/"
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="GhostSweep on Instagram"
                                className={LINK}
                            >
                                <Instagram className="h-4 w-4" />
                            </Link>
                            <Link
                                href="https://www.tiktok.com/@ghostsweep_?lang=en"
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="GhostSweep on TikTok"
                                className={LINK}
                            >
                                <Music2 className="h-4 w-4" />
                            </Link>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-10 sm:grid-cols-3 md:contents">
                        {COLUMNS.map((col) => (
                            <nav key={col.title} aria-label={col.title}>
                                <h2 className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">
                                    {col.title}
                                </h2>
                                <ul className="mt-4 space-y-3 text-sm">
                                    {col.links.map((l) => (
                                        <li key={l.href}>
                                            {l.anchor ? (
                                                <a href={l.href} className={LINK}>
                                                    {l.label}
                                                </a>
                                            ) : (
                                                <Link href={l.href} className={LINK}>
                                                    {l.label}
                                                </Link>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </nav>
                        ))}
                    </div>
                </div>

                <div className="mt-14 border-t border-border pt-6">
                    <p className="text-xs text-foreground/60">
                        © {new Date().getFullYear()} GhostSweep Inc. Privacy-first.
                    </p>
                </div>
            </div>
        </footer>
    );
}

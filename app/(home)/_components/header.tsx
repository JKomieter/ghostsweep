"use client";

import { useState } from "react";
import Link from "next/link";
import { Logo } from "@/svgs";
import { ArrowRight, Menu, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

const links = [
    { href: "/how-it-works", label: "How it works" },
    { href: "/security", label: "Security" },
    { href: "/blogs", label: "Blog" },
    { href: "/breach-check", label: "Breach checker" },
    { href: "/#pricing", label: "Pricing", anchor: true },
    { href: "/#faq", label: "FAQ", anchor: true },
    { href: "/about", label: "About" },
];

const LINK_CLASS =
    "rounded-sm text-foreground/60 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

function NavLinks({
    className = "",
    onClick,
}: {
    className?: string;
    onClick?: () => void;
}) {
    return (
        <nav className={className}>
            {links.map((link) =>
                link.anchor ? (
                    <a
                        key={link.href}
                        href={link.href}
                        className={LINK_CLASS}
                        onClick={onClick}
                    >
                        {link.label}
                    </a>
                ) : (
                    <Link
                        key={link.href}
                        href={link.href}
                        className={LINK_CLASS}
                        onClick={onClick}
                    >
                        {link.label}
                    </Link>
                )
            )}
        </nav>
    );
}

export default function Header() {
    const [mobileOpen, setMobileOpen] = useState(false);
    const closeMobile = () => setMobileOpen(false);

    return (
        <header className="sticky top-0 z-50 border-b border-border bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/75">
            <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-5 sm:px-8">
                {/* Logo */}
                <Link
                    href="/"
                    onClick={closeMobile}
                    className="flex items-center gap-2.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                    <Logo className="h-5 w-auto" />
                    <span className="text-[15px] font-semibold tracking-tight text-foreground">
                        GhostSweep
                    </span>
                </Link>

                {/* Desktop nav */}
                <NavLinks className="hidden items-center gap-6 text-[13px] lg:flex xl:gap-7" />

                {/* Desktop right */}
                <div className="hidden items-center gap-4 lg:flex">
                    <ThemeToggle />
                    <Link
                        href="/login"
                        className={`${LINK_CLASS} text-[13px]`}
                    >
                        Log in
                    </Link>
                    <Link
                        href="/login?mode=signup"
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3.5 text-[13px] font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                        Start free scan
                        <ArrowRight className="h-3 w-3" />
                    </Link>
                </div>

                {/* Mobile menu button */}
                <div className="flex items-center gap-1 lg:hidden">
                    <ThemeToggle />
                    <button
                        type="button"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-foreground/60 transition hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        onClick={() => setMobileOpen((prev) => !prev)}
                        aria-label="Toggle navigation menu"
                        aria-expanded={mobileOpen}
                    >
                        {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                    </button>
                </div>
            </div>

            {/* Mobile dropdown */}
            {mobileOpen && (
                <div className="border-t border-border bg-background lg:hidden">
                    <div className="mx-auto max-w-6xl space-y-5 px-5 py-5 sm:px-8">
                        <NavLinks
                            onClick={closeMobile}
                            className="flex flex-col gap-4 text-[15px]"
                        />

                        <div className="space-y-3 border-t border-border pt-5">
                            <Link
                                href="/login"
                                className={`${LINK_CLASS} block text-[15px]`}
                                onClick={closeMobile}
                            >
                                Log in
                            </Link>
                            <Link
                                href="/login?mode=signup"
                                onClick={closeMobile}
                                className="flex h-11 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90"
                            >
                                Start free scan
                                <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                        </div>
                    </div>
                </div>
            )}
        </header>
    );
}

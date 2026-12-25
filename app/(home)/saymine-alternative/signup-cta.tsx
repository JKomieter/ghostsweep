"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { trackFunnel } from "@/lib/analytics";

/** The page's one action. ref=saymine is saved on the new user (lib/signup-source.ts). */
export default function SignupCta({ placement }: { placement: string }) {
    return (
        <Link
            href="/login?mode=signup&ref=saymine"
            onClick={() => trackFunnel({ name: "homepage_cta_clicked", props: { placement: `saymine:${placement}` } })}
            className="group inline-flex h-12 items-center justify-center gap-2 rounded-md bg-primary px-8 text-base font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
            Start free scan
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
    );
}

"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { trackRedditPageVisit } from "@/lib/reddit-pixel";

/**
 * Reddit Pixel PageVisit for the first page and every client-side route change. Loads nothing
 * unless the pixel is configured and allowed — see lib/reddit-pixel.ts.
 */
export default function RedditPixel() {
    const pathname = usePathname();
    const lastPath = useRef<string | null>(null);

    useEffect(() => {
        // StrictMode runs effects twice in development: one visit per path change
        if (lastPath.current === pathname) return;
        lastPath.current = pathname;
        trackRedditPageVisit();
    }, [pathname]);

    return null;
}

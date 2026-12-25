"use client";

import { useEffect } from "react";

/** How long an article must be on screen before it counts as a view. */
const VIEW_AFTER_MS = 5000;

/** Counts a view once the article has been on screen for a few seconds, once per tab. Renders nothing. */
export function BlogViewCounter({ slug }: { slug: string }) {
    useEffect(() => {
        const key = `blog-viewed:${slug}`;
        let timer: ReturnType<typeof setTimeout> | undefined;

        const count = () => {
            document.removeEventListener("visibilitychange", onVisibility);
            try {
                if (sessionStorage.getItem(key)) return;
                sessionStorage.setItem(key, "1");
            } catch {
                // Storage blocked: count it anyway
            }
            fetch("/api/blog_views", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ slug }),
                keepalive: true,
            }).catch(() => {});
        };
        // A tab opened in the background doesn't count until someone looks at it
        const onVisibility = () => {
            clearTimeout(timer);
            if (document.visibilityState === "visible") timer = setTimeout(count, VIEW_AFTER_MS);
        };

        onVisibility();
        document.addEventListener("visibilitychange", onVisibility);
        return () => {
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisibility);
        };
    }, [slug]);

    return null;
}

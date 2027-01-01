"use client";

import { usePathname } from "next/navigation";

// The Qurius chat widget is off for now (removed from home-page-client.tsx in January 2027). This guard and the
// qurius.app entries in next.config.ts stay so it can come back. It loaded only on the homepage,
// but it injects its launcher/iframe into <body>, which survives client-side
// navigation. Hide those elements on every route other than the homepage.
const HOMEPAGE_PATHS = new Set(["/"]);

export default function ChatWidgetGuard() {
    const pathname = usePathname();
    if (HOMEPAGE_PATHS.has(pathname)) return null;

    return (
        <style>{`
            #qurius-widget-launcher,
            #qurius-widget-iframe-container,
            #qurius-widget-fallback-close {
                display: none !important;
            }
        `}</style>
    );
}

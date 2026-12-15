"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import * as pixel from "@/lib/meta-pixels";
import { adPixelsAllowed } from "@/lib/ad-consent";

interface FBProps {
    eventId?: string;
}

// Loads only where lib/ad-consent.ts allows (not for EU/EEA/UK visitors or with Global Privacy Control).
// No <noscript> image fallback: it's rendered on the server, so it couldn't be gated.
const FBPixel = ({ eventId }: FBProps) => {
    const [allowed, setAllowed] = useState(false);
    const [loaded, setLoaded] = useState(false);
    // Path of the last PageView sent, so each page counts once
    const trackedPath = useRef<string | null>(null);
    const pathname = usePathname();
    const pixelId = eventId || pixel.FB_PIXEL_ID;

    useEffect(() => {
        let live = true;
        void adPixelsAllowed().then((ok) => {
            if (live) setAllowed(ok);
        });
        return () => {
            live = false;
        };
    }, []);

    // Client-side route changes only: pixel.js sends the first page's PageView itself
    useEffect(() => {
        if (!loaded || trackedPath.current === pathname) return;
        trackedPath.current = pathname;
        pixel.pageview();
    }, [pathname, loaded]);

    if (!allowed) return null;

    return (
        <Script
            id="fb-pixel"
            src="/scripts/pixel.js"
            strategy="afterInteractive"
            onLoad={() => {
                trackedPath.current = window.location.pathname;
                setLoaded(true);
            }}
            data-pixel-id={pixelId}
        />
    );
};

export default FBPixel;
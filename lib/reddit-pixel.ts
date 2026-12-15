// Reddit Pixel, for Reddit Ads conversion tracking. Every call to Reddit goes through this file.
//
// Privacy rules (GhostSweep is a privacy product):
// - Only event names are sent, plus value/currency/conversionId on Purchase. The functions below
//   take nothing else, so emails, names, scan results and inbox data can't be passed by mistake.
// - Nothing loads without NEXT_PUBLIC_REDDIT_PIXEL_ID, in local development (unless
//   NEXT_PUBLIC_REDDIT_PIXEL_IN_DEV=true), or when lib/ad-consent.ts says no (EU/EEA/UK visitors,
//   Global Privacy Control).
// - pixel-config.reddit.com is deliberately not allowed by our CSP (next.config.ts). That remote
//   config is what switches on Reddit's "automatic advanced matching" (reading email and phone
//   fields off the page) and codeless click events. With it blocked, the pixel only sends what we call here.
// - Reddit's script itself strips query strings to rdt_cid and utm_* before sending the page URL.

import { adPixelsAllowed } from "@/lib/ad-consent";

const PIXEL_ID = process.env.NEXT_PUBLIC_REDDIT_PIXEL_ID;
const ENABLED_IN_DEV = process.env.NEXT_PUBLIC_REDDIT_PIXEL_IN_DEV === "true";
const SCRIPT_SRC = "https://www.redditstatic.com/ads/pixel.js";
const SIGNUP_STORAGE_KEY = "rdt_signup_sent";

type RdtCommand = "init" | "track";
type RedditEvent = "PageVisit" | "SignUp" | "Purchase";

type Rdt = ((...args: unknown[]) => void) & {
    callQueue?: unknown[][];
    sendEvent?: (...args: unknown[]) => void;
};

declare global {
    interface Window {
        rdt?: Rdt;
    }
}

export type RedditPurchase = {
    /** Amount actually charged, in major units (12.99), from the Stripe checkout session */
    value: number;
    /** ISO currency code from the Stripe checkout session, e.g. "USD" */
    currency: string;
    /** Stripe checkout session ID: Reddit dedupes on it, so a reloaded success page counts once */
    conversionId: string;
};

function isConfigured(): boolean {
    if (typeof window === "undefined" || !PIXEL_ID) return false;
    return process.env.NODE_ENV === "production" || ENABLED_IN_DEV;
}

/**
 * Runs `fn` only if the pixel is configured and this visitor may get ad pixels. Every call waits on
 * the same consent decision, so calls run in the order they were made.
 */
function whenAllowed(fn: () => void) {
    if (!isConfigured()) return;
    void adPixelsAllowed().then((ok) => {
        if (ok) fn();
    });
}

let initialised = false;

/**
 * Reddit's standard base code, run lazily on the first call: a queueing rdt() stub, the pixel.js
 * script tag, then init. Events called before pixel.js arrives wait in the queue, and init always
 * comes first, so a Purchase fired on page load isn't lost or sent ahead of init.
 */
function getRdt(): Rdt | null {
    if (!initialised) {
        initialised = true;
        if (!window.rdt) {
            const rdt: Rdt = (...args: unknown[]) => {
                if (rdt.sendEvent) rdt.sendEvent.call(rdt, ...args);
                else rdt.callQueue?.push(args);
            };
            rdt.callQueue = [];
            window.rdt = rdt;

            const script = document.createElement("script");
            script.src = SCRIPT_SRC;
            script.async = true;
            document.head.appendChild(script);
        }
        send("init", PIXEL_ID);
    }
    return window.rdt ?? null;
}

function send(command: RdtCommand, ...args: unknown[]) {
    try {
        window.rdt?.(command, ...args);
    } catch {
        // Ad tracking must never break the product
    }
}

/** Only call once consent is settled (inside whenAllowed) */
function track(event: RedditEvent, params?: RedditPurchase) {
    if (!getRdt()) return;
    if (params) send("track", event, params);
    else send("track", event);
}

/** Loads the pixel on first use; called for the first page and every client-side route change. */
export function trackRedditPageVisit() {
    whenAllowed(() => track("PageVisit"));
}

let signUpSent = false;

/** A brand-new user connected their first inbox. Sent at most once per browser. */
export function trackRedditSignUp() {
    whenAllowed(() => {
        if (signUpSent) return;
        try {
            if (localStorage.getItem(SIGNUP_STORAGE_KEY)) return;
            localStorage.setItem(SIGNUP_STORAGE_KEY, "1");
        } catch {
            // Storage unavailable: the in-memory flag still stops a double send on this page
        }
        signUpSent = true;
        track("SignUp");
    });
}

const purchasesSent = new Set<string>();

/** A completed Stripe checkout. Sent once per checkout session; Reddit also dedupes on conversionId. */
export function trackRedditPurchase({ value, currency, conversionId }: RedditPurchase) {
    if (!conversionId || purchasesSent.has(conversionId)) return;
    if (!Number.isFinite(value) || value < 0 || !/^[A-Z]{3}$/.test(currency)) return;
    purchasesSent.add(conversionId);
    // Built field by field so nothing but these three can ever reach Reddit
    whenAllowed(() => track("Purchase", { value, currency, conversionId }));
}

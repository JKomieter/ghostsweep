// The one place the browser decides whether ad pixels (Meta, Reddit) may load. We have no consent
// banner, so a visitor gets none when:
// - they're in the EU, EEA or UK, where ad cookies need opt-in consent (decided by /api/ad-region), or
// - their browser sends Global Privacy Control (an opt-out California law treats as binding).
// Anything unknown (region check failed, no storage) means no pixels: we fail closed.
// When a consent banner is added, check its stored choice in decide() too.

const STORAGE_KEY = "gs_ad_region";

let decision: Promise<boolean> | null = null;

/** Resolves once per page load; the region answer is cached for the tab's session. */
export function adPixelsAllowed(): Promise<boolean> {
    if (typeof window === "undefined") return Promise.resolve(false);
    if (!decision) decision = decide();
    return decision;
}

function sendsGlobalPrivacyControl(): boolean {
    try {
        return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
    } catch {
        return true;
    }
}

async function decide(): Promise<boolean> {
    if (sendsGlobalPrivacyControl()) return false;

    try {
        const cached = sessionStorage.getItem(STORAGE_KEY);
        if (cached === "allowed") return true;
        if (cached === "blocked") return false;
    } catch {
        // No storage: ask the server
    }

    try {
        const res = await fetch("/api/ad-region", { cache: "no-store" });
        if (!res.ok) return false;
        const { allowed } = (await res.json()) as { allowed?: unknown };
        const ok = allowed === true;
        try {
            sessionStorage.setItem(STORAGE_KEY, ok ? "allowed" : "blocked");
        } catch {
            // Not cached: asked again on the next page load
        }
        return ok;
    } catch {
        return false;
    }
}

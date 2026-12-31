// When this person last opened their dashboard, kept in their own browser and never sent to us. A new
// device has no last visit, so the dashboard shows the last 30 days instead.

/** Coming back within this long is the same visit, so a refresh doesn't clear what's new. */
export const SAME_VISIT_MS = 6 * 60 * 60 * 1000;

export type StoredVisit = {
    /** Last time the dashboard was open */
    seen: number;
    /** End of the visit before this one: what "since your last visit" counts from. Null on the first visit. */
    previous: number | null;
};

export type Visit = StoredVisit & {
    /** The first look of a new visit by someone who has been here before */
    returned: boolean;
};

export function parseVisit(raw: string | null): StoredVisit | null {
    if (!raw) return null;
    try {
        const v = JSON.parse(raw);
        if (typeof v?.seen !== "number" || !(v.previous === null || typeof v.previous === "number")) return null;
        return { seen: v.seen, previous: v.previous };
    } catch {
        return null;
    }
}

/** The visit this look belongs to. Store `seen` and `previous` for next time. */
export function currentVisit(stored: StoredVisit | null, now: number): Visit {
    if (!stored || stored.seen > now) return { seen: now, previous: null, returned: false };
    if (now - stored.seen <= SAME_VISIT_MS) return { seen: now, previous: stored.previous, returned: false };
    return { seen: now, previous: stored.seen, returned: true };
}

/** How long they were away, as a label for analytics. */
export function awayBucket(previous: number, now: number): string {
    const days = (now - previous) / 86_400_000;
    if (days < 2) return "1 day";
    if (days < 7) return "2-6 days";
    if (days < 30) return "7-29 days";
    return "30+ days";
}

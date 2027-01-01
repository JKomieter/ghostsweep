// What the dashboard tells someone who comes back: what GhostSweep found since they were last here, what
// is waiting on them, and when they can scan again. Only real, dated events: the first scan's own results
// aren't "new", and nothing is made up to fill a quiet week. Pure; loaded by app/api/dashboard/whats-new.

import { formatMoney, formatSum, hasTotal, sumMoney } from "@/lib/money";
import { breachKey } from "@/lib/breaches";
import { needsAttention, nextStep, type DeletionRequestState } from "@/lib/deletion-status";
import { RECOVERABLE_VALUE_TYPES, isCounted, type ValueRow } from "@/lib/found-values";
import type { ConnectedInbox } from "@/lib/sweep-queue";

const DAY = 86_400_000;
/** How far back we look for someone with no last visit on this device, and the furthest we ever look. */
export const DEFAULT_LOOKBACK_DAYS = 30;
export const MAX_LOOKBACK_DAYS = 90;
/** Gift cards and credits expiring within this many days are worth a mention. */
export const EXPIRING_WITHIN_DAYS = 30;
/** Don't suggest a new scan sooner than this: there'd be little new email to read. */
export const RESCAN_AFTER_DAYS = 7;

export type NewAccount = { at: string; name: string | null };
export type FoundBreach = { at: string; name: string; year: string | null; passwords: boolean };
export type FoundMoney = { at: string; cents: number; currency: string | null };
export type WaitingItem = { id: string; kind: "request" | "expiring"; title: string; detail: string; href: string };
export type ScanStatus = {
    state: "ready" | "running" | "used" | "unlimited";
    /** Free users (and a used-up Buster Pass) get one scan a month; Buster Pass owners have a number left */
    left: number | null;
    lastScanAt: string;
    /** When the monthly scan comes back (only when it's used) */
    nextAt: string | null;
    /** The connected inbox that has waited longest for a scan */
    inbox: ConnectedInbox | null;
};

export type WhatsNewResponse = {
    /** Keeps each person's last visit apart on a shared browser */
    visitor: string;
    /** False until the first scan finishes: there's nothing to come back to yet */
    scanned: boolean;
    paid: boolean;
    accounts: NewAccount[];
    breaches: FoundBreach[];
    money: FoundMoney[];
    waiting: WaitingItem[];
    scan: ScanStatus | null;
};

/** Results of the first scan are still being saved for a while after it finishes. */
export function newSince(firstScanAt: string, now: Date): string {
    const settled = new Date(firstScanAt).getTime() + 60 * 60 * 1000;
    return new Date(Math.max(settled, now.getTime() - MAX_LOOKBACK_DAYS * DAY)).toISOString();
}

type BreachInfo = { name?: string | null; breach_date?: string | null; data_classes?: unknown; raw?: Record<string, unknown> | null } | null;
export type DatedBreach = { breach_id: string; at: string; breach: BreachInfo };

/** Distinct breaches first recorded after `since`. One we already knew, found on a second account, isn't new. */
export function foundBreaches(rows: DatedBreach[], since: string): FoundBreach[] {
    const first = new Map<string, DatedBreach>();
    for (const r of rows) {
        const key = breachKey(r);
        const known = first.get(key);
        if (!known || r.at < known.at) first.set(key, r);
    }
    return [...first.values()]
        .filter((r) => r.at > since && r.breach?.name)
        .sort((a, b) => b.at.localeCompare(a.at))
        .map((r) => ({
            at: r.at,
            // HIBP's readable title; its name is an id like "UnderArmour"
            name: typeof r.breach!.raw?.Title === "string" ? r.breach!.raw.Title : r.breach!.name!,
            year: r.breach!.breach_date?.slice(0, 4) ?? null,
            passwords: Array.isArray(r.breach!.data_classes) && r.breach!.data_classes.some((c) => String(c).toLowerCase() === "passwords"),
        }));
}

export type DatedValue = ValueRow & { id: string; created_at: string; expiry_date: string | null; service_name: string | null };

const isMoney = (v: DatedValue) => (RECOVERABLE_VALUE_TYPES as readonly string[]).includes(v.type ?? "") && isCounted(v) && Number(v.amount) > 0;

/** Money in the dashboard's own total that was found after `since`. */
export function foundMoney(values: DatedValue[], since: string): FoundMoney[] {
    return values.filter((v) => isMoney(v) && v.created_at > since).map((v) => ({ at: v.created_at, cents: Math.round(Number(v.amount)), currency: v.currency ?? null }));
}

const VALUE_NAME: Record<string, string> = { gift_card: "gift card", coupon: "coupon", rewards: "reward", refund: "refund" };
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Free users see that something expires and what it's worth, not where it is: the same as the value page. */
export function expiringItems(values: DatedValue[], paid: boolean, now: Date): WaitingItem[] {
    const today = now.toISOString().slice(0, 10);
    const last = new Date(now.getTime() + EXPIRING_WITHIN_DAYS * DAY).toISOString().slice(0, 10);
    return values
        .filter((v) => isMoney(v) && v.expiry_date && v.expiry_date.slice(0, 10) >= today && v.expiry_date.slice(0, 10) <= last)
        .sort((a, b) => a.expiry_date!.localeCompare(b.expiry_date!))
        .map((v) => {
            const days = Math.round((Date.parse(v.expiry_date!.slice(0, 10)) - Date.parse(today)) / DAY);
            const what = `${v.currency ? `${formatMoney(Number(v.amount), v.currency)} ` : ""}${VALUE_NAME[v.type ?? ""] ?? "credit"}`;
            return {
                id: `value:${v.id}`,
                kind: "expiring" as const,
                title: `${paid && v.service_name ? `${v.service_name} ${what}` : `A ${what}`} expires ${days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}`,
                detail: "Use it before it's gone.",
                href: "/dashboard/value-recovery",
            };
        });
}

/** Deletion requests only the user can move on: the same ones the Deletions tab marks. */
export function waitingRequests(rows: (DeletionRequestState & { id: string; name: string | null })[]): WaitingItem[] {
    return rows.filter(needsAttention).map((r) => ({
        id: `request:${r.id}`,
        kind: "request" as const,
        title: `Your deletion request to ${r.name ?? "a company"}`,
        detail: nextStep(r, r.name ?? "The company"),
        href: "/dashboard/accounts?tab=deletions",
    }));
}

/** A few of each kind, so a list of requests never hides something about to expire. */
export function shownWaiting(items: WaitingItem[], each = 2): WaitingItem[] {
    return (["request", "expiring"] as const).flatMap((kind) => items.filter((i) => i.kind === kind).slice(0, each));
}

export type FinishedScan = { email: string | null; email_provider: string | null; completed_at: string };

export function scanStatus(o: {
    plan: "free" | "buster" | "pro" | "sentinel";
    /** Scans the plan allows right now (lib/sweep-queue scanAllowance) */
    allowance: number;
    active: number;
    credits: number | null | undefined;
    connected: ConnectedInbox[];
    /** Finished scans, newest first */
    finished: FinishedScan[];
    now: Date;
}): ScanStatus | null {
    if (o.finished.length === 0) return null;
    const lastOf = (i: ConnectedInbox) =>
        o.finished.find((s) => s.email_provider === i.provider && s.email?.toLowerCase() === i.email.toLowerCase())?.completed_at ?? "";
    const inbox = [...o.connected].sort((a, b) => lastOf(a).localeCompare(lastOf(b)))[0] ?? null;
    const state = o.active > 0 ? "running" : o.allowance === Infinity ? "unlimited" : o.allowance > 0 ? "ready" : "used";
    return {
        state,
        left: o.plan === "buster" && (o.credits ?? 0) > 0 ? o.credits! : null,
        lastScanAt: o.finished[0].completed_at,
        nextAt: state === "used" ? new Date(Date.UTC(o.now.getUTCFullYear(), o.now.getUTCMonth() + 1, 1)).toISOString() : null,
        inbox,
    };
}

/** Offer a scan at the top of the dashboard: one is allowed, and the last one was long enough ago to be worth it. */
export function shouldOfferScan(scan: ScanStatus | null, now: Date): boolean {
    return !!scan && scan.state === "ready" && !!scan.inbox && now.getTime() - new Date(scan.lastScanAt).getTime() >= RESCAN_AFTER_DAYS * DAY;
}

export type Change = { key: "accounts" | "breaches" | "money"; title: string; detail: string; href: string };

function listNames(names: string[], total: number): string {
    const shown = names.slice(0, 3);
    const more = total - shown.length;
    return more > 0 ? `${shown.join(", ")} and ${more} more` : shown.join(", ");
}

/** The lines under "Since your last visit". `previous` is the end of their last visit, null when unknown. */
export function changesSince(data: Pick<WhatsNewResponse, "accounts" | "breaches" | "money">, previous: number | null, now: Date): Change[] {
    const since = new Date(previous ?? now.getTime() - DEFAULT_LOOKBACK_DAYS * DAY).toISOString();
    const recent = <T extends { at: string }>(rows: T[]) => rows.filter((r) => new Date(r.at).getTime() > new Date(since).getTime());
    const breaches = recent(data.breaches), accounts = recent(data.accounts), money = recent(data.money);
    const out: Change[] = [];
    if (breaches.length) {
        const passwords = breaches.filter((b) => b.passwords).length;
        out.push({
            key: "breaches",
            title: `We found your email in ${breaches.length} more ${breaches.length === 1 ? "breach" : "breaches"}`,
            detail:
                listNames(breaches.map((b) => (b.year ? `${b.name} (${b.year})` : b.name)), breaches.length) +
                (!passwords ? "" : passwords < breaches.length ? `. ${passwords} of them exposed passwords.` : passwords === 1 ? ". It exposed passwords." : ". They all exposed passwords."),
            href: "/dashboard/breaches",
        });
    }
    if (accounts.length) {
        const names = accounts.map((a) => a.name).filter((n): n is string => !!n);
        out.push({
            key: "accounts",
            title: `${plural(accounts.length, "new account")} found`,
            detail: names.length ? listNames(names, accounts.length) : "Found in email you've received or an inbox you added.",
            href: "/dashboard/accounts",
        });
    }
    if (money.length) {
        const sum = sumMoney(money.map((m) => ({ amount: m.cents, currency: m.currency })));
        out.push({
            key: "money",
            title: hasTotal(sum) ? `${formatSum(sum)} found` : `${money.length} ${money.length === 1 ? "gift card or credit" : "gift cards or credits"} found`,
            detail: `In gift cards, rewards and refunds: ${plural(money.length, "item")} to claim.`,
            href: "/dashboard/value-recovery",
        });
    }
    return out;
}

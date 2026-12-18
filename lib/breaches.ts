// A user's breaches, the same way on every screen (dashboard, Settings, Accounts, account details):
// the user_breaches links whose service is one of the user's own accounts (not deleted), counted as
// distinct breaches. Plus whether the breach check actually ran, so a failed or missing check shows
// as "Couldn't check breaches" / "Not checked yet" instead of 0.
//
// The check itself runs in ghostsweep-api (src/utils/breach-check.ts), at scan time and daily for paid
// plans, and records its outcome on gmail_accounts / microsoft_accounts.

import type { SupabaseClient } from "@supabase/supabase-js";

export type BreachCheckState = "ok" | "failed" | "not_checked";

export interface InboxCheck {
    email: string | null;
    last_breach_check_at: string | null;
    breach_check_error: string | null;
    breach_check_failed_at: string | null;
}

export interface BreachCheckStatus {
    state: BreachCheckState;
    /** Most recent successful check of any inbox */
    checkedAt: string | null;
    /** Inboxes whose latest check failed */
    failedInboxes: string[];
    /** Inboxes never checked */
    uncheckedInboxes: string[];
}

const time = (v: string | null) => (v ? new Date(v).getTime() : 0);

/**
 * failed: some inbox's latest check failed (its last failure is newer than its last success).
 * not_checked: no inbox has been checked yet, or some never have (and none failed).
 * ok: every connected inbox has been checked and its latest check succeeded.
 */
export function breachCheckStatus(inboxes: InboxCheck[]): BreachCheckStatus {
    const failedInboxes = inboxes
        .filter((i) => i.breach_check_failed_at && time(i.breach_check_failed_at) >= time(i.last_breach_check_at))
        .map((i) => i.email ?? "");
    const uncheckedInboxes = inboxes
        .filter((i) => !i.last_breach_check_at && !i.breach_check_failed_at)
        .map((i) => i.email ?? "");
    const checkedAt = inboxes.reduce<string | null>(
        (latest, i) => (i.last_breach_check_at && time(i.last_breach_check_at) > time(latest) ? i.last_breach_check_at : latest),
        null,
    );
    const state: BreachCheckState =
        failedInboxes.length > 0 ? "failed" : inboxes.length === 0 || uncheckedInboxes.length > 0 ? "not_checked" : "ok";
    return { state, checkedAt, failedInboxes, uncheckedInboxes };
}

export interface BreachLink {
    id: string;
    breach_id: string;
    service_id: string;
    email: string | null;
    created_at: string;
    breach: {
        id: string;
        name: string | null;
        domain: string | null;
        breach_date: string | null;
        data_classes: string[] | null;
        is_sensitive: boolean | null;
        pwn_count: number | null;
        description: string | null;
        raw: Record<string, unknown> | null;
    } | null;
    service: { id: string; name: string | null; domain: string | null; logo_url: string | null } | null;
}

/** Only links to the user's own (not deleted) accounts count. Older scans linked breaches to services the user doesn't have. */
export function ownedBreachLinks<T extends { service_id: string }>(links: T[], ownedServiceIds: Set<string>): T[] {
    return links.filter((l) => ownedServiceIds.has(l.service_id));
}

/** Distinct breaches among the links (one breach can affect several of the user's accounts). */
export function countBreaches(links: { breach_id: string }[]): number {
    return new Set(links.map((l) => l.breach_id)).size;
}

/** Service ids of every breached account, for flags and risk. */
export function breachedServiceIds(links: { service_id: string }[]): Set<string> {
    return new Set(links.map((l) => l.service_id));
}

export interface UserBreaches {
    links: BreachLink[];
    count: number;
    check: BreachCheckStatus;
}

const PAGE = 1000;

async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
        const { data, error } = await page(from, from + PAGE - 1);
        if (error) throw error;
        out.push(...(data ?? []));
        if (!data || data.length < PAGE) return out;
    }
}

/** Throws on any database error: callers must show an error, never 0. */
export async function loadUserBreaches(supabase: SupabaseClient, userId: string): Promise<UserBreaches> {
    const [links, owned, gmail, outlook] = await Promise.all([
        fetchAll<BreachLink>((from, to) =>
            supabase
                .from("user_breaches")
                .select(
                    `id, breach_id, service_id, email, created_at,
                     breach:breaches ( id, name, domain, breach_date, data_classes, is_sensitive, pwn_count, description, raw ),
                     service:services ( id, name, domain, logo_url )`,
                )
                .eq("user_id", userId)
                .order("created_at", { ascending: false })
                .range(from, to) as unknown as PromiseLike<{ data: BreachLink[] | null; error: unknown }>,
        ),
        fetchAll<{ service_id: string; status: string | null }>((from, to) =>
            supabase.from("user_services").select("service_id, status").eq("user_id", userId).order("id").range(from, to),
        ),
        supabase.from("gmail_accounts").select("gmail_address, last_breach_check_at, breach_check_error, breach_check_failed_at").eq("user_id", userId),
        supabase.from("microsoft_accounts").select("outlook_address, last_breach_check_at, breach_check_error, breach_check_failed_at").eq("user_id", userId),
    ]);
    if (gmail.error) throw gmail.error;
    if (outlook.error) throw outlook.error;

    const ownedIds = new Set(owned.filter((s) => s.status !== "deleted").map((s) => s.service_id));
    const mine = ownedBreachLinks(links, ownedIds).map((l) => ({
        ...l,
        breach: Array.isArray(l.breach) ? l.breach[0] ?? null : l.breach,
        service: Array.isArray(l.service) ? l.service[0] ?? null : l.service,
    }));

    const inboxes: InboxCheck[] = [
        ...(gmail.data ?? []).map((g) => ({ email: g.gmail_address, last_breach_check_at: g.last_breach_check_at, breach_check_error: g.breach_check_error, breach_check_failed_at: g.breach_check_failed_at })),
        ...(outlook.data ?? []).map((o) => ({ email: o.outlook_address, last_breach_check_at: o.last_breach_check_at, breach_check_error: o.breach_check_error, breach_check_failed_at: o.breach_check_failed_at })),
    ];

    return { links: mine, count: countBreaches(mine), check: breachCheckStatus(inboxes) };
}

/** Plain-language summary for a count that might not be known. */
export function breachCountLabel(count: number, check: BreachCheckStatus): string {
    if (count > 0) return String(count);
    if (check.state === "failed") return "Couldn't check";
    if (check.state === "not_checked") return "Not checked yet";
    return "0";
}

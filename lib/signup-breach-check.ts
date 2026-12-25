// Breach check for the address someone signed up with, so a new user sees something real before they
// connect an inbox. Connected inboxes are checked by ghostsweep-api (src/utils/breach-check.ts) and are
// left alone here.
//
//   - Only a confirmed address: anyone can type someone else's email into the sign-up form.
//   - Results go to email_breaches, like a connected inbox's. No email is sent.
//   - The outcome is kept in the user's app_metadata, which only the server can write. A failed check
//     is recorded as failed, never as "no breaches".
//   - "Delete all scanned data" records "cleared", so the check doesn't quietly run again.

import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { InboxCheck } from "@/lib/breaches";
import { siteDomain } from "@/lib/password-import";

export const SIGNUP_CHECK_KEY = "signup_breach_check";
const RECHECK_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
const RETRY_FAILED_AFTER_MS = 10 * 60 * 1000;
const HIBP_URL = "https://haveibeenpwned.com/api/v3/breachedaccount/";

export type SignupCheckStatus = "ok" | "failed" | "cleared";
export interface SignupCheckRecord {
    email: string;
    status: SignupCheckStatus;
    at: string;
    /** Last successful check, kept when a later one fails */
    okAt?: string | null;
}

type UserLike = Pick<User, "email" | "email_confirmed_at" | "app_metadata">;

/** The address to check: only once the user has proved it's theirs. */
export function confirmedEmail(user: UserLike): string | null {
    return user.email && user.email_confirmed_at ? user.email.toLowerCase() : null;
}

/** The last outcome for the current address (an old address's outcome doesn't count). */
export function readSignupCheck(user: UserLike): SignupCheckRecord | null {
    const r = user.app_metadata?.[SIGNUP_CHECK_KEY] as SignupCheckRecord | undefined;
    return r && r.email === confirmedEmail(user) ? r : null;
}

export function needsSignupCheck(user: UserLike, connectedEmails: string[], now = Date.now()): boolean {
    const email = confirmedEmail(user);
    if (!email || connectedEmails.some((e) => e.toLowerCase() === email)) return false;
    const last = readSignupCheck(user);
    if (!last) return true;
    if (last.status === "cleared") return false;
    const age = now - new Date(last.at).getTime();
    return age > (last.status === "ok" ? RECHECK_AFTER_MS : RETRY_FAILED_AFTER_MS);
}

/** The outcome in the shape lib/breaches uses for a connected inbox's check. */
export function signupInboxCheck(user: UserLike): InboxCheck | null {
    const r = readSignupCheck(user);
    if (!r || r.status === "cleared") return null;
    return {
        email: r.email,
        last_breach_check_at: r.status === "ok" ? r.at : r.okAt ?? null,
        breach_check_error: r.status === "failed" ? "failed" : null,
        breach_check_failed_at: r.status === "failed" ? r.at : null,
    };
}

interface HibpBreach {
    Name: string;
    Title?: string;
    Domain?: string;
    BreachDate?: string;
    AddedDate?: string;
    ModifiedDate?: string;
    PwnCount?: number;
    Description?: string;
    LogoPath?: string;
    DataClasses?: string[];
    IsVerified?: boolean;
    IsFabricated?: boolean;
    IsSensitive?: boolean;
    IsRetired?: boolean;
    IsSpamList?: boolean;
}

type Options = { apiKey?: string; fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void> };

/** [] only when HIBP answers 404 ("in no breaches"). Anything else that isn't a list throws. */
async function fetchBreaches(email: string, opts: Options): Promise<HibpBreach[]> {
    const apiKey = opts.apiKey ?? process.env.HIBP_API_KEY;
    if (!apiKey) throw new Error("HIBP_API_KEY is not set");
    const doFetch = opts.fetchImpl ?? fetch;
    const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    for (let attempt = 0; ; attempt++) {
        const res = await doFetch(`${HIBP_URL}${encodeURIComponent(email)}?truncateResponse=false`, {
            headers: { "hibp-api-key": apiKey, "User-Agent": "GhostSweep/1.0" },
            cache: "no-store",
            signal: AbortSignal.timeout(10_000),
        });
        if (res.status === 404) return [];
        if (res.ok) {
            const body: unknown = await res.json();
            if (!Array.isArray(body)) throw new Error("HIBP answered with something that isn't a list");
            return body as HibpBreach[];
        }
        // The key is shared with the scan servers, so a short wait is normal
        const wait = Number(res.headers.get("retry-after")) || 2;
        if (res.status !== 429 || attempt >= 2 || wait > 6) throw new Error(`HIBP returned ${res.status}`);
        await sleep((wait + 1) * 1000);
    }
}

/** Row for the shared breaches table, the same as ghostsweep-api's toBreachRow. */
function toRow(b: HibpBreach) {
    return {
        domain: siteDomain(b.Domain),
        breach_date: b.BreachDate ?? null,
        pwn_count: b.PwnCount ?? null,
        data_classes: b.DataClasses ?? [],
        description: b.Description ?? null,
        is_sensitive: b.IsSensitive ?? null,
        name: b.Name,
        raw: {
            title: b.Title ?? null,
            added_at: b.AddedDate ?? null,
            modified_at: b.ModifiedDate ?? null,
            is_verified: b.IsVerified ?? null,
            is_fabricated: b.IsFabricated ?? null,
            is_retired: b.IsRetired ?? null,
            is_spam_list: b.IsSpamList ?? null,
            logo_path: b.LogoPath ?? null,
        },
    };
}

/** One stored id per breach name. Asked one name at a time: old copies of a breach can fill a page. */
async function storedIds(admin: SupabaseClient, names: string[]): Promise<Map<string, string>> {
    const ids = new Map<string, string>();
    for (let i = 0; i < names.length; i += 10) {
        await Promise.all(
            names.slice(i, i + 10).map(async (name) => {
                const { data, error } = await admin.from("breaches").select("id").eq("name", name).order("id").limit(1);
                if (error) throw error;
                if (data?.[0]) ids.set(name, data[0].id as string);
            }),
        );
    }
    return ids;
}

async function saveBreaches(admin: SupabaseClient, userId: string, email: string, listed: HibpBreach[]) {
    const byName = new Map(listed.filter((b) => b.Name).map((b) => [b.Name, b]));
    const names = [...byName.keys()];
    if (names.length === 0) return;

    let ids = await storedIds(admin, names);
    const missing = names.filter((n) => !ids.has(n));
    if (missing.length > 0) {
        const { error } = await admin
            .from("breaches")
            .upsert(missing.map((n) => toRow(byName.get(n)!)), { onConflict: "domain, breach_date, name", ignoreDuplicates: true });
        if (error) throw error;
        ids = new Map([...ids, ...(await storedIds(admin, missing))]);
    }

    const now = new Date().toISOString();
    const { error } = await admin
        .from("email_breaches")
        .upsert([...ids.values()].map((breach_id) => ({ user_id: userId, email, breach_id, last_seen_at: now })), { onConflict: "user_id,email,breach_id" });
    if (error) throw error;
}

export async function recordSignupCheck(admin: SupabaseClient, userId: string, record: SignupCheckRecord): Promise<void> {
    // Only this key changes: Supabase merges app_metadata
    const { error } = await admin.auth.admin.updateUserById(userId, { app_metadata: { [SIGNUP_CHECK_KEY]: record } });
    if (error) throw error;
}

/** Check the confirmed sign-up address and save the outcome. False when the check failed. */
export async function runSignupCheck(admin: SupabaseClient, user: UserLike & { id: string }, opts: Options = {}): Promise<boolean> {
    const email = confirmedEmail(user);
    if (!email) return false;
    const previous = readSignupCheck(user);
    let ok = true;
    try {
        await saveBreaches(admin, user.id, email, await fetchBreaches(email, opts));
    } catch (err) {
        ok = false;
        console.error("signup breach check failed:", err instanceof Error ? err.message : err);
    }
    const at = new Date().toISOString();
    await recordSignupCheck(admin, user.id, {
        email,
        status: ok ? "ok" : "failed",
        at,
        okAt: ok ? at : previous?.status === "ok" ? previous.at : previous?.okAt ?? null,
    });
    return ok;
}

// --- What the dashboard card says ---

type CardBreach = { name: string | null; domain: string | null; breach_date: string | null; data_classes: string[] | null; is_sensitive: boolean | null; raw: Record<string, unknown> | null };
export interface ExposureSummary {
    total: number;
    /** Newest first; sensitive breaches are counted but not named here */
    breaches: { name: string; date: string | null; exposed: string[] }[];
    sensitive: number;
    /** Breaches that exposed a password (sensitive ones included) */
    withPassword: number;
    /** Where to change a password first */
    passwordSites: string[];
}

const exposesPassword = (b: CardBreach) => (b.data_classes ?? []).some((c) => /^passwords$/i.test(c));

export function summarizeExposure(breaches: CardBreach[]): ExposureSummary {
    const named = (b: CardBreach) => (b.raw?.title as string | undefined) || b.name || b.domain || "Unknown breach";
    const open = breaches.filter((b) => !b.is_sensitive).sort((a, b) => (b.breach_date ?? "").localeCompare(a.breach_date ?? ""));
    return {
        total: breaches.length,
        breaches: open.map((b) => ({ name: named(b), date: b.breach_date, exposed: b.data_classes ?? [] })),
        sensitive: breaches.length - open.length,
        withPassword: breaches.filter(exposesPassword).length,
        // Only breaches of a website: a combo list isn't somewhere you can change a password
        passwordSites: open.filter((b) => exposesPassword(b) && b.domain).map(named),
    };
}

// How risky each account is, and the Privacy Score, from the same factors, so the "riskiest
// accounts" list and the score always tell the same story. Computed live from the user's accounts:
// deleting an account, or a new breach, changes both on the next load.
//
// Account risk (0-100), biggest factor first:
//   1. Breaches: the service was breached (more for passwords, payment or ID data exposed)
//   2. Sensitive data: what this kind of account holds (bank, government ID, health, email...)
//   3. How long unused: an account you've forgotten is one you won't notice being misused
//   4. Age (small): older accounts tend to have weaker passwords and stale details

import { protectedReason } from "@/lib/protected-senders";

const DAY = 24 * 60 * 60 * 1000;

/** What an account of this category typically holds, 0-20 */
const CATEGORY_SENSITIVITY: Record<string, { points: number; label: string }> = {
    "Financial & Payments": { points: 20, label: "financial data" },
    "Government & Identity": { points: 20, label: "identity documents" },
    "Email & Communication": { points: 18, label: "your messages (and password resets for other accounts)" },
    "Health & Fitness": { points: 15, label: "health data" },
    "Cloud & Storage": { points: 15, label: "your files" },
    Dating: { points: 12, label: "private messages and photos" },
    "Shopping & E-commerce": { points: 10, label: "saved cards and addresses" },
    "Travel & Transportation": { points: 10, label: "passport and travel details" },
    "Telecom & Utilities": { points: 10, label: "billing details and your address" },
    "Food & Delivery": { points: 8, label: "saved cards and addresses" },
    "Social Media": { points: 8, label: "personal posts and contacts" },
    "Productivity & Work": { points: 6, label: "work documents" },
    "AI Tools": { points: 6, label: "your chat history" },
    "Developer & Tech": { points: 6, label: "code and API keys" },
    "Security & Privacy": { points: 6, label: "security settings" },
    Education: { points: 5, label: "school records" },
    "Streaming & Entertainment": { points: 4, label: "saved cards" },
    Gaming: { points: 4, label: "saved cards" },
};

/** Breach data classes (HIBP names) that make a breach worse */
const SEVERE_DATA = /password|credit card|bank account|social security|government issued|passport|security questions|financial|health|partial credit/i;

export interface RiskBreach {
    name: string | null;
    breach_date?: string | null;
    data_classes?: string[] | null;
}

export interface RiskInput {
    category?: string | null;
    domain?: string | null;
    first_seen_at?: string | null;
    last_seen_at?: string | null;
    breaches: RiskBreach[];
}

export interface AccountRisk {
    score: number;
    level: "high" | "medium" | "low";
    /** Plain-English reasons, most important first */
    reasons: string[];
}

function sensitivityOf(input: RiskInput): { points: number; label: string } | null {
    const byCategory = input.category ? CATEGORY_SENSITIVITY[input.category] : undefined;
    if (byCategory) return byCategory;
    const reason = protectedReason({ domain: input.domain, category: input.category });
    if (reason === "financial") return CATEGORY_SENSITIVITY["Financial & Payments"];
    if (reason === "government") return CATEGORY_SENSITIVITY["Government & Identity"];
    if (reason === "healthcare") return CATEGORY_SENSITIVITY["Health & Fitness"];
    if (reason === "email_provider") return CATEGORY_SENSITIVITY["Email & Communication"];
    return null;
}

const years = (ms: number) => ms / (365.25 * DAY);

export function accountRisk(input: RiskInput, now = new Date()): AccountRisk {
    let score = 0;
    const reasons: string[] = [];

    // 1. Breaches: up to 50
    if (input.breaches.length > 0) {
        const severe = input.breaches.flatMap((b) => b.data_classes ?? []).filter((d) => SEVERE_DATA.test(d));
        const points = Math.min(50, 35 + (input.breaches.length - 1) * 5 + (severe.length > 0 ? 10 : 0));
        score += points;
        const newest = [...input.breaches].sort((a, b) => (b.breach_date ?? "").localeCompare(a.breach_date ?? ""))[0];
        const year = newest.breach_date ? ` (${newest.breach_date.slice(0, 4)})` : "";
        const exposed = [...new Set(input.breaches.flatMap((b) => b.data_classes ?? []))].slice(0, 3).map((d) => d.toLowerCase());
        reasons.push(
            input.breaches.length === 1
                ? `In the ${newest.name ?? "a"} breach${year}${exposed.length ? `: ${exposed.join(", ")} exposed` : ""}`
                : `In ${input.breaches.length} breaches, latest ${newest.name ?? ""}${year}`,
        );
    }

    // 2. Sensitive data: up to 20
    const sensitivity = sensitivityOf(input);
    if (sensitivity) {
        score += sensitivity.points;
        if (sensitivity.points >= 8) reasons.push(`Holds ${sensitivity.label}`);
    } else {
        score += 3;
    }

    // 3. How long unused: up to 20
    if (input.last_seen_at) {
        const unused = years(now.getTime() - new Date(input.last_seen_at).getTime());
        const points = unused >= 3 ? 20 : unused >= 2 ? 15 : unused >= 1 ? 10 : unused >= 0.5 ? 4 : 0;
        score += points;
        if (unused >= 1) reasons.push(`Not used in ${Math.floor(unused)} year${Math.floor(unused) === 1 ? "" : "s"}`);
    }

    // 4. Age: up to 5
    const first = input.first_seen_at ?? input.last_seen_at;
    if (first) {
        const age = years(now.getTime() - new Date(first).getTime());
        score += Math.min(5, Math.max(0, Math.floor(age / 2)));
        if (age >= 8 && reasons.length < 3) reasons.push(`Opened ${Math.floor(age)} years ago`);
    }

    score = Math.min(100, Math.round(score));
    const level = score >= 50 ? "high" : score >= 25 ? "medium" : "low";
    if (reasons.length === 0) reasons.push("No breach, still in use, low-sensitivity data");
    return { score, level, reasons };
}

/** Riskiest first; ties go to the longer unused account, then the name for a stable order */
export function compareAccountRisk<T extends { id: string; risk: AccountRisk; last_seen_at?: string | null }>(a: T, b: T): number {
    if (b.risk.score !== a.risk.score) return b.risk.score - a.risk.score;
    const seen = (r: T) => (r.last_seen_at ? new Date(r.last_seen_at).getTime() : 0);
    return seen(a) - seen(b) || a.id.localeCompare(b.id);
}

// --- Privacy Score -------------------------------------------------------------------------------

export interface ScoreFactor {
    key: "breaches" | "sensitive_unused" | "unused" | "footprint";
    label: string;
    /** Points this factor takes off (0 to max) */
    lost: number;
    max: number;
    /** What it's based on, e.g. "3 breached accounts" */
    detail: string;
    /** How to win these points back */
    howToRaise: string;
}

export interface PrivacyScore {
    score: number;
    factors: ScoreFactor[];
}

export interface ScoredAccount {
    risk: AccountRisk;
    breached: boolean;
    sensitive: boolean;
    unused: boolean;
}

/** Inputs for the score, from each live account (no deletion request) and its risk */
export function scoredAccount(input: RiskInput, now = new Date()): ScoredAccount {
    const risk = accountRisk(input, now);
    const unusedYears = input.last_seen_at ? years(now.getTime() - new Date(input.last_seen_at).getTime()) : 0;
    return {
        risk,
        breached: input.breaches.length > 0,
        sensitive: (sensitivityOf(input)?.points ?? 0) >= 15,
        unused: unusedYears >= 1,
    };
}

/** Points each account costs, and the most a factor can take off */
const RATES = {
    breaches: { per: 8, max: 40 },
    sensitive_unused: { per: 0.25, max: 30 },
    unused: { per: 0.05, max: 15 },
    footprint: { per: 0.01, max: 10 },
} as const;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** "Each one you delete wins back 0.25 points", or how many to delete before it starts moving */
function raiseText(action: string, count: number, rate: { per: number; max: number }): string {
    const per = `${rate.per} point${rate.per === 1 ? "" : "s"}`;
    const over = Math.ceil((count * rate.per - rate.max) / rate.per);
    if (over > 0) return `${action} This factor is at its limit: after ${over} more, each one wins back ${per}.`;
    return `${action} Each one wins back ${per}.`;
}

/**
 * 100 minus what each factor takes off. Every account in a factor costs a fixed number of points, up to
 * the factor's limit, so deleting or fixing accounts moves the score straight away, and no single
 * factor decides it. Each factor says what to do to win its points back.
 */
export function privacyScore(accounts: ScoredAccount[]): PrivacyScore {
    const breached = accounts.filter((a) => a.breached).length;
    const sensitiveUnused = accounts.filter((a) => a.sensitive && a.unused && !a.breached).length;
    const unused = accounts.filter((a) => a.unused && !a.breached && !a.sensitive).length;
    const total = accounts.length;

    const lost = (count: number, rate: { per: number; max: number }) => round1(Math.min(rate.max, count * rate.per));
    const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    const factors: ScoreFactor[] = [
        {
            key: "breaches",
            label: "Breached accounts",
            max: RATES.breaches.max,
            lost: lost(breached, RATES.breaches),
            detail: plural(breached, "account") + " in a known breach",
            howToRaise: raiseText("Delete the breached accounts you don't use. For ones you keep, change the password (and anywhere you reused it).", breached, RATES.breaches),
        },
        {
            key: "sensitive_unused",
            label: "Unused sensitive accounts",
            max: RATES.sensitive_unused.max,
            lost: lost(sensitiveUnused, RATES.sensitive_unused),
            detail: plural(sensitiveUnused, "unused account") + " holding financial, ID, health, email or file data",
            howToRaise: raiseText("Delete the bank, ID, health, email and storage accounts you no longer use.", sensitiveUnused, RATES.sensitive_unused),
        },
        {
            key: "unused",
            label: "Forgotten accounts",
            max: RATES.unused.max,
            lost: lost(unused, RATES.unused),
            detail: plural(unused, "other account") + " not used in a year or more",
            howToRaise: raiseText("Delete accounts you haven't used in a year.", unused, RATES.unused),
        },
        {
            key: "footprint",
            label: "Overall footprint",
            max: RATES.footprint.max,
            lost: lost(total, RATES.footprint),
            detail: plural(total, "account") + " in total",
            howToRaise: raiseText("Fewer accounts, less exposure.", total, RATES.footprint),
        },
    ];
    const score = Math.max(0, Math.round(100 - factors.reduce((s, f) => s + f.lost, 0)));
    return { score, factors };
}

// --- Wiring helpers ------------------------------------------------------------------------------

/** service_id -> the breaches linked to it (lib/breaches loadUserBreaches links) */
export function breachesByService(
    links: { service_id: string; breach_id?: string; breach: RiskBreach | null }[],
): Map<string, RiskBreach[]> {
    const out = new Map<string, RiskBreach[]>();
    const seen = new Set<string>();
    for (const l of links) {
        if (!l.breach) continue;
        const key = `${l.service_id}:${l.breach_id ?? l.breach.name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.set(l.service_id, [...(out.get(l.service_id) ?? []), l.breach]);
    }
    return out;
}

type One<T> = T | T[] | null | undefined;
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

/** Risk input for a user_services row and its joined service */
export function riskInputOf(
    row: { service_id: string | null; first_seen_at?: string | null; last_seen_at?: string | null },
    service: One<{ category?: string | null; domain?: string | null }>,
    byService: Map<string, RiskBreach[]>,
): RiskInput {
    const s = first(service);
    return {
        category: s?.category ?? null,
        domain: s?.domain ?? null,
        first_seen_at: row.first_seen_at ?? null,
        last_seen_at: row.last_seen_at ?? null,
        breaches: (row.service_id && byService.get(row.service_id)) || [],
    };
}

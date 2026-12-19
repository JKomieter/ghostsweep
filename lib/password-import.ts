// Import accounts from a password manager export. Runs in the browser: the file never leaves the
// user's device. Only each login's website (as a registrable domain, like ghostsweep-api's sweeps)
// and its username when that's an email address are kept; passwords, notes, TOTP secrets, cards
// and everything else are dropped here, before anything is sent. The server re-checks every entry
// (POST /api/password_import) with the same functions.
//
// Formats: Bitwarden / Vaultwarden (unencrypted .json or .csv), and the CSV exports of 1Password,
// LastPass, Chrome / Edge, Firefox and Safari. Any other CSV with a URL column works too.
import { getDomainWithoutSuffix, parse as parseHost } from "tldts";
import { tenantOf } from "./tenant-platforms";

export type ImportEntry = { domain: string; email: string | null };

export type ImportResult = {
    entries: ImportEntry[];
    /** Logins read from the file */
    logins: number;
    /** Logins without a usable website (apps, IP addresses, local or intranet sites) */
    skipped: number;
    format: "bitwarden_json" | "csv";
};

export class ImportError extends Error {
    code: "ENCRYPTED" | "UNREADABLE" | "NO_URL_COLUMN" | "EMPTY";
    constructor(code: ImportError["code"], message: string) {
        super(message);
        this.code = code;
        this.name = "ImportError";
    }
}

/** Most entries one import may send. Bigger vaults are cut here (the server enforces it too). */
export const MAX_IMPORT_ENTRIES = 3000;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Hosts that never belong to a company account: home networks, intranets, test domains
const PRIVATE_TLDS = new Set(["local", "lan", "home", "internal", "intranet", "corp", "localhost", "test", "invalid", "example", "arpa"]);

/**
 * The registrable domain of a login's website ("https://accounts.google.com/x" -> "google.com"), or null
 * when it isn't a public website: app links (androidapp://), IP addresses, localhost, intranet hosts.
 */
export function siteDomain(uri: string | null | undefined): string | null {
    let raw = (uri ?? "").trim();
    if (!raw || raw.length > 2048) return null;
    // Only web addresses; "androidapp://com.x", "iosapp://", "ftp://", LastPass's "http://sn" notes
    const scheme = raw.match(/^([a-z][a-z0-9+.-]*):\/\//i)?.[1]?.toLowerCase();
    if (scheme && scheme !== "http" && scheme !== "https") return null;
    if (!scheme) raw = `https://${raw}`;

    const info = parseHost(raw, { allowPrivateDomains: false });
    if (info.isIp || !info.hostname || !info.domain || !info.publicSuffix) return null;
    if (!info.isIcann) return null; // not under a real public suffix: "router.lan", "nas.home"
    const tld = info.publicSuffix.split(".").pop()!;
    if (PRIVATE_TLDS.has(tld)) return null;
    // A customer's subdomain on a platform (acme.zendesk.com) is its own account, as in sweeps
    const domain = tenantOf(info.hostname)?.domain ?? info.domain.toLowerCase();
    return isImportableDomain(domain) ? domain : null;
}

/** True when `domain` is already a registrable public domain, exactly as siteDomain returns it. Used by the server. */
export function isImportableDomain(domain: unknown): domain is string {
    if (typeof domain !== "string" || domain.length < 4 || domain.length > 253) return false;
    if (!/^[a-z0-9.-]+$/.test(domain) || domain.startsWith(".") || domain.includes("..")) return false;
    const info = parseHost(`https://${domain}`, { allowPrivateDomains: false });
    const expected = tenantOf(domain)?.domain ?? info.domain;
    if (info.isIp || !info.isIcann || !info.publicSuffix || info.hostname !== domain || expected !== domain) return false;
    return !PRIVATE_TLDS.has(info.publicSuffix.split(".").pop()!);
}

/** The username when it's an email address, lowercased; otherwise null (plain usernames aren't kept). */
export function emailUsername(username: string | null | undefined): string | null {
    const u = (username ?? "").trim().toLowerCase();
    return u.length <= 254 && EMAIL_RE.test(u) ? u : null;
}

/** The brand label: "amazon.co.uk" -> "amazon". Mirrors domainLabel in ghostsweep-api src/utils/domain-name.ts. */
export function domainLabel(domain: string): string {
    const tenant = tenantOf(domain);
    if (tenant) return tenant.tenant;
    const label = getDomainWithoutSuffix(domain, { allowPrivateDomains: false });
    if (label) return label;
    const parts = domain.split(".");
    return parts.length > 1 ? parts[parts.length - 2] : parts[0];
}

/** A service name from its domain: "super-app.com.au" -> "Super App". Mirrors nameFromDomain in ghostsweep-api. */
export function nameFromDomain(domain: string): string {
    return domainLabel(domain)
        .split(/[-_]+/)
        .filter(Boolean)
        .map((chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1))
        .join(" ");
}

// ─── CSV ───────────────────────────────────────────────────────

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = "";
    let quoted = false;
    const s = text.replace(/^\uFEFF/, "");
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (quoted) {
            if (c === '"') {
                if (s[i + 1] === '"') {
                    field += '"';
                    i++;
                } else quoted = false;
            } else field += c;
        } else if (c === '"') quoted = true;
        else if (c === ",") {
            row.push(field);
            field = "";
        } else if (c === "\n" || c === "\r") {
            if (c === "\r" && s[i + 1] === "\n") i++;
            row.push(field);
            rows.push(row);
            row = [];
            field = "";
        } else field += c;
    }
    if (field !== "" || row.length) {
        row.push(field);
        rows.push(row);
    }
    return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

const norm = (h: string) => h.trim().toLowerCase().replace(/[\s_-]+/g, "");
// Header names used by each manager's CSV, normalised (lowercase, no spaces/underscores/dashes)
const URL_HEADERS = ["loginuri", "url", "website", "websiteurl", "loginurl", "uri", "urls", "weburl", "address"];
const USER_HEADERS = ["loginusername", "username", "user", "login", "email", "emailaddress", "loginname"];
const TYPE_HEADERS = ["type"];

function column(headers: string[], names: string[]): number {
    for (const name of names) {
        const i = headers.indexOf(name);
        if (i !== -1) return i;
    }
    return -1;
}

function fromCsv(text: string): { logins: [string, string][] } {
    const rows = parseCsv(text);
    if (rows.length === 0) throw new ImportError("EMPTY", "That file is empty.");
    const headers = rows[0].map(norm);
    const urlCol = column(headers, URL_HEADERS);
    if (urlCol === -1) {
        throw new ImportError("NO_URL_COLUMN", "We couldn't find a website column in that file. Export your passwords as CSV from your password manager and try again.");
    }
    const userCol = column(headers, USER_HEADERS);
    const typeCol = column(headers, TYPE_HEADERS);
    const logins: [string, string][] = [];
    for (const r of rows.slice(1)) {
        // Bitwarden CSV: notes, cards and identities have type "note" etc. and no login
        if (typeCol !== -1 && r[typeCol] && r[typeCol].trim().toLowerCase() !== "login") continue;
        logins.push([r[urlCol] ?? "", userCol === -1 ? "" : r[userCol] ?? ""]);
    }
    return { logins };
}

// ─── Bitwarden / Vaultwarden JSON ──────────────────────────────

type BitwardenItem = { type?: number; login?: { username?: string | null; uris?: { uri?: string | null }[] | null } | null };

function fromBitwardenJson(data: { encrypted?: boolean; items?: BitwardenItem[] }): { logins: [string, string][] } {
    if (data.encrypted) {
        throw new ImportError("ENCRYPTED", "That export is encrypted. Export again as .json or .csv without a password (we never upload the file), then delete it when you're done.");
    }
    const logins: [string, string][] = [];
    for (const item of data.items ?? []) {
        if (item?.type !== 1 || !item.login) continue; // 1 = login
        const username = item.login.username ?? "";
        // A login can list several websites: keep them in one entry so it counts as one login
        const uris = (item.login.uris ?? []).map((u) => u?.uri?.trim() ?? "").filter(Boolean);
        logins.push([uris.join(" "), username]);
    }
    return { logins };
}

// ─── Entry point ───────────────────────────────────────────────

/** Reads an export and keeps only websites and email usernames, one entry per domain. */
export function parseVaultExport(text: string): ImportResult {
    const trimmed = text.replace(/^\uFEFF/, "").trimStart();
    let logins: [string, string][];
    let format: ImportResult["format"];
    if (trimmed.startsWith("{")) {
        let data: unknown;
        try {
            data = JSON.parse(trimmed);
        } catch {
            throw new ImportError("UNREADABLE", "We couldn't read that file. Export your passwords as CSV or as unencrypted JSON and try again.");
        }
        ({ logins } = fromBitwardenJson(data as { encrypted?: boolean; items?: BitwardenItem[] }));
        format = "bitwarden_json";
    } else {
        ({ logins } = fromCsv(text));
        format = "csv";
    }

    // One entry per domain. Keep an email username when any login for the domain has one.
    const byDomain = new Map<string, string | null>();
    let skipped = 0;
    let loginCount = 0;
    for (const [uri, username] of logins) {
        loginCount++;
        // Some managers put several URLs in one cell
        const domains = uri
            .split(/[\s,]+/)
            .map(siteDomain)
            .filter((d): d is string => !!d);
        if (domains.length === 0) {
            skipped++;
            continue;
        }
        const email = emailUsername(username);
        for (const d of domains) {
            if (!byDomain.has(d) || (!byDomain.get(d) && email)) byDomain.set(d, email);
        }
    }
    if (loginCount === 0) throw new ImportError("EMPTY", "We didn't find any logins in that file.");

    const entries = [...byDomain].map(([domain, email]) => ({ domain, email })).slice(0, MAX_IMPORT_ENTRIES);
    return { entries, logins: loginCount, skipped, format };
}

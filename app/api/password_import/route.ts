// POST /api/password_import: add the accounts from a password manager export to the user's list.
// The browser parses the export (lib/password-import.ts) and sends only { domain, email } pairs: the
// file, passwords and notes never reach us. Every entry is checked again here.
//
// Domains resolve to services the way inbox sweeps do (ghostsweep-api src/google/utils/
// service-normalization.ts): an exact domain match (its parent service if it has one), then the same
// brand on another domain ending, otherwise a new service named from the domain. Accounts the user
// already has are left as they are. New rows have source 'password_manager' and no email_provider, so
// a fresh inbox sweep doesn't clear them (see supabase/migrations/20261218000003_password_manager_source.sql).
//
// Safe defaults (lib/import-defaults.ts): government, banks and lenders, schools, healthcare, utilities
// and email providers come in as Keep ("check before deleting"), and a service we create gets the
// category the rules know, so risk is scored on its real data type. Nothing comes in selected for deletion.
// In the review step the user can mark an entry "Keep" or "Not mine" (a family member's login): "Not
// mine" is remembered in user_excluded_domains, and those domains are skipped on every later import and scan.
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { MAX_IMPORT_ENTRIES, domainLabel, emailUsername, isImportableDomain, nameFromDomain } from "@/lib/password-import";
import { importDefaults, parseImportChoice } from "@/lib/import-defaults";
import { isExcluded, loadExcludedDomains } from "@/lib/excluded-domains";

/** New services one import may create; the rest are reported as not added. */
const MAX_NEW_SERVICES = 500;
const CHUNK = 150;
/** Labels this short match too many unrelated brands to link across domain endings ("app.de", "go.jp"). */
const MIN_LABEL_FOR_CROSS_MATCH = 5;

function fail(status: number, error: string) {
    return NextResponse.json({ error }, { status });
}

function chunks<T>(items: T[], size = CHUNK): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
    return out;
}

export async function POST(req: NextRequest) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return fail(401, "Unauthorized");

    let body: { entries?: unknown };
    try {
        body = await req.json();
    } catch {
        return fail(400, "Invalid JSON body");
    }
    if (!Array.isArray(body.entries) || body.entries.length === 0) return fail(400, "No websites to import");
    if (body.entries.length > MAX_IMPORT_ENTRIES) return fail(400, `Import up to ${MAX_IMPORT_ENTRIES} websites at a time`);

    // Re-check every entry: a domain exactly as the parser makes it, and an email or nothing
    const emailFor = new Map<string, string | null>();
    const keepChosen = new Set<string>();
    const notMine = new Set<string>();
    let invalid = 0;
    for (const e of body.entries as { domain?: unknown; email?: unknown; choice?: unknown }[]) {
        const domain = typeof e?.domain === "string" ? e.domain.trim().toLowerCase() : null;
        if (!isImportableDomain(domain)) {
            invalid++;
            continue;
        }
        const choice = parseImportChoice(e.choice);
        if (choice === "not_mine") {
            notMine.add(domain);
            continue;
        }
        if (choice === "keep") keepChosen.add(domain);
        const email = typeof e.email === "string" ? emailUsername(e.email) : null;
        if (!emailFor.has(domain) || (!emailFor.get(domain) && email)) emailFor.set(domain, email);
    }

    const admin = createAdminClient();
    try {
        // "Not mine": remembered, so this and later imports (and scans) skip them
        if (notMine.size > 0) {
            const { error } = await admin
                .from("user_excluded_domains")
                .upsert([...notMine].map((domain) => ({ user_id: user.id, domain, reason: "not_mine" })), { onConflict: "user_id,domain", ignoreDuplicates: true });
            if (error) throw error;
        }
        const excluded = await loadExcludedDomains(admin, user.id);
        let skippedNotMine = notMine.size;
        for (const d of [...emailFor.keys()]) {
            if (isExcluded(d, excluded)) {
                emailFor.delete(d);
                skippedNotMine++;
            }
        }
        const domains = [...emailFor.keys()];
        if (domains.length === 0) {
            if (skippedNotMine > 0) return NextResponse.json({ ok: true, added: 0, already_found: 0, not_added: invalid, not_mine: skippedNotMine, kept: 0 });
            return fail(400, "None of those are websites we can add");
        }

        // 1) Services we already know, by exact domain
        const serviceFor = new Map<string, string>();
        for (const part of chunks(domains)) {
            const { data, error } = await admin.from("services").select("id, domain, parent_service_id").in("domain", part);
            if (error) throw error;
            for (const s of data ?? []) serviceFor.set(s.domain, s.parent_service_id ?? s.id);
        }

        // 2) The same brand on another ending: "amazon.de" -> the existing amazon.com service
        const unmatched = domains.filter((d) => !serviceFor.has(d));
        const labels = [...new Set(unmatched.map(domainLabel).filter((l) => l.length >= MIN_LABEL_FOR_CROSS_MATCH && /^[a-z0-9-]+$/.test(l)))];
        const byLabel = new Map<string, string>();
        for (const part of chunks(labels, 40)) {
            const { data, error } = await admin
                .from("services")
                .select("id, domain, parent_service_id")
                .or(part.map((l) => `domain.ilike.${l}.*`).join(","))
                .order("created_at", { ascending: true })
                .limit(2000);
            if (error) throw error;
            for (const s of data ?? []) {
                const label = domainLabel(s.domain);
                if (part.includes(label) && !byLabel.has(label)) byLabel.set(label, s.parent_service_id ?? s.id);
            }
        }
        for (const d of unmatched) {
            const id = byLabel.get(domainLabel(d));
            if (id) serviceFor.set(d, id);
        }

        // 3) New services for the rest (capped, so one file can't flood the shared services table)
        const toCreate = domains.filter((d) => !serviceFor.has(d));
        const creating = toCreate.slice(0, MAX_NEW_SERVICES);
        const notAdded = toCreate.length - creating.length;
        for (const part of chunks(creating)) {
            const { error } = await admin
                .from("services")
                .upsert(part.map((domain) => {
                    // What the rules know about it (a .gov site is government), so risk sees its data type
                    const category = importDefaults({ domain }).category;
                    return { domain, name: nameFromDomain(domain) || domain, ...(category ? { category, category_source: "heuristic" } : {}) };
                }), { onConflict: "domain", ignoreDuplicates: true });
            if (error) throw error;
            // ignoreDuplicates returns nothing for rows that already existed: read them all back
            const { data, error: readError } = await admin.from("services").select("id, domain, parent_service_id").in("domain", part);
            if (readError) throw readError;
            for (const s of data ?? []) serviceFor.set(s.domain, s.parent_service_id ?? s.id);
        }

        // 4) Skip accounts the user already has (found by a sweep or an earlier import)
        const wanted = new Map<string, string | null>(); // service_id -> email
        const userKept = new Set<string>(); // service ids the user marked Keep in the review
        for (const d of domains) {
            const id = serviceFor.get(d);
            if (!id) continue;
            if (!wanted.has(id) || (!wanted.get(id) && emailFor.get(d))) wanted.set(id, emailFor.get(d) ?? null);
            if (keepChosen.has(d)) userKept.add(id);
        }
        // The services' own domain and category decide the safe default (an existing bank service keeps its category)
        const serviceInfo = new Map<string, { domain: string; category: string | null }>();
        for (const part of chunks([...wanted.keys()])) {
            const { data, error } = await admin.from("services").select("id, domain, category").in("id", part);
            if (error) throw error;
            for (const s of data ?? []) serviceInfo.set(s.id, { domain: s.domain, category: s.category });
        }
        const have = new Set<string>();
        for (const part of chunks([...wanted.keys()])) {
            const { data, error } = await admin.from("user_services").select("service_id").eq("user_id", user.id).in("service_id", part);
            if (error) throw error;
            for (const r of data ?? []) have.add(r.service_id);
        }

        // 5) Add the new ones: Keep when the user chose it or the account is one to check before deleting
        const now = new Date().toISOString();
        const rows = [...wanted]
            .filter(([id]) => !have.has(id))
            .map(([service_id, email]) => {
                const info = serviceInfo.get(service_id);
                const keep = userKept.has(service_id) || (info ? importDefaults(info).keep : false);
                return {
                    user_id: user.id,
                    service_id,
                    source: "password_manager",
                    email_provider: null,
                    email,
                    is_account: true,
                    is_spam: false,
                    is_whitelisted: keep,
                    email_count: 0,
                    updated_at: now,
                };
            });
        for (const part of chunks(rows, 500)) {
            const { error } = await admin.from("user_services").upsert(part, { onConflict: "user_id,service_id", ignoreDuplicates: true });
            if (error) throw error;
        }

        return NextResponse.json({
            ok: true,
            added: rows.length,
            already_found: have.size,
            not_added: notAdded + invalid,
            not_mine: skippedNotMine,
            // Added as Keep: check before deleting
            kept: rows.filter((r) => r.is_whitelisted).length,
        });
    } catch (e) {
        console.error("Password manager import failed:", e);
        return fail(500, "Couldn't import your accounts. Try again.");
    }
}

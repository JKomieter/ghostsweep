// Deletion requests v2: which accounts GhostSweep can send a request for, what to warn about before it
// does, and the drafts. Shared by POST /api/deletion_requests/preview and /queue, so the queue re-checks
// exactly what the preview showed. Pure apart from loadCandidates (which takes the caller's client).
import type { SupabaseClient } from "@supabase/supabase-js";
import { canSendTo, emailTrust } from "@/lib/playbook-trust";
import { blocksNewRequest } from "@/lib/deletion-send-policy";
import { isCounted, isCountedSubscription, isPossible, isPossibleSubscription, type ValueRow } from "@/lib/found-values";
import { buildDeletionEmail, type DeletionEmail } from "@/lib/deletion-request-template";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Categories where deleting the account can cost the user more than clutter. */
export const SENSITIVE_CATEGORIES = ["Financial & Payments", "Government & Identity", "Health & Fitness", "Productivity & Work"];
/** Email from the service this recently means the user may still use the account. */
export const RECENT_USE_DAYS = 90;

export type IneligibleCode =
    | "NOT_GMAIL"
    | "SENDER_NOT_CONNECTED"
    | "IMPORTED_NO_MAILBOX"
    | "OUTLOOK_SEND_NOT_ALLOWED"
    | "GMAIL_SEND_NOT_ALLOWED"
    | "NO_DELETION_EMAIL"
    | "UNTRUSTED_EMAIL"
    | "EMAIL_DEAD"
    | "ALREADY_ACTIVE";

const INELIGIBLE_REASON: Record<IneligibleCode, string> = {
    NOT_GMAIL: "GhostSweep can only send from Gmail or Outlook. Use the steps on the account page instead.",
    SENDER_NOT_CONNECTED: "The email account this was found in isn't connected anymore. Reconnect it in Settings to send from it.",
    IMPORTED_NO_MAILBOX: "This account came from your password manager, and its email address isn't a connected Gmail or Outlook mailbox. Connect that mailbox to send from it, or use the steps on the account page.",
    OUTLOOK_SEND_NOT_ALLOWED: "Your Outlook connection is read-only. Allow GhostSweep to send from this address to send it.",
    GMAIL_SEND_NOT_ALLOWED: "Your Gmail connection is read-only. Allow GhostSweep to send from this address to send it.",
    NO_DELETION_EMAIL: "We don't have a deletion email address for this company. Use the steps on the account page instead.",
    UNTRUSTED_EMAIL: "We haven't confirmed this company's deletion address, so we won't send from your email. The account page lets you send it yourself.",
    EMAIL_DEAD: "That address doesn't take deletion requests. Use their deletion page or account settings instead.",
    ALREADY_ACTIVE: "There's already a deletion request for this account.",
};

export type Candidate = {
    user_service_id: string;
    service_id: string | null;
    service_name: string;
    domain: string | null;
    logo_url: string | null;
    category: string | null;
    account_email: string | null;
    /** The mailbox the request goes out from. */
    sender_provider: SenderProvider | null;
    last_seen_at: string | null;
    /** The playbook's deletion address; only set when GhostSweep may send to it. */
    receiver: string | null;
    eligible: boolean;
    code?: IneligibleCode;
    reason?: string;
};

type Playbook = { deletion_email: string | null; verified_at: string | null; email_status: string | null };
type ServiceJoin = {
    id: string;
    name: string | null;
    domain: string | null;
    category: string | null;
    logo_url: string | null;
    service_deletion_playbooks: Playbook | Playbook[] | null;
};
export type CandidateSource = {
    id: string;
    service_id: string | null;
    email: string | null;
    email_provider: string | null;
    last_seen_at: string | null;
    services: ServiceJoin | ServiceJoin[] | null;
};

export type SenderProvider = "gmail" | "outlook";

/**
 * The user's mailboxes GhostSweep can send from, by lowercased address. Outlook addresses are listed with
 * whether the user allowed sending (the normal Outlook connect is read-only).
 */
export type Senders = Map<string, { provider: SenderProvider; canSend: boolean }>;

const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

const isProvider = (p: string | null | undefined): p is SenderProvider => p === "gmail" || p === "outlook";

/**
 * The mailbox a v2 request goes out from. An account found by a sweep uses the mailbox it was found in.
 * One imported from a password manager has no mailbox, so it uses the connected one with its address.
 */
export function senderProviderFor(emailProvider: string | null | undefined, address: string | null | undefined, senders: Senders): SenderProvider | null {
    if (isProvider(emailProvider)) return emailProvider;
    return (address && senders.get(address.trim().toLowerCase())?.provider) || null;
}

/** Which mailbox a sent request lives in, for links and follow-ups. v1 requests always went out from Gmail. */
export function requestSenderProvider(
    flowVersion: number | null | undefined,
    emailProvider: string | null | undefined,
    senderEmail: string | null | undefined,
    outlookAddresses: Set<string>,
): SenderProvider {
    if (flowVersion !== 2) return "gmail";
    if (isProvider(emailProvider)) return emailProvider;
    return senderEmail && outlookAddresses.has(senderEmail.trim().toLowerCase()) ? "outlook" : "gmail";
}

/** The user's connected Outlook addresses, lowercased. */
export async function loadOutlookAddresses(supabase: SupabaseClient, userId: string): Promise<Set<string>> {
    const { data } = await supabase.from("microsoft_accounts").select("outlook_address").eq("user_id", userId);
    return new Set((data ?? []).map((a) => String(a.outlook_address ?? "").toLowerCase()).filter(Boolean));
}

/** Whether GhostSweep may send a request for this account, and to which address. */
export function toCandidate(
    us: CandidateSource,
    senders: Senders,
    existing: { status: string | null; deletion_method: string | null } | null | undefined,
): Candidate {
    const service = one(us.services);
    const playbook = one(service?.service_deletion_playbooks);
    const base: Omit<Candidate, "eligible" | "code" | "reason"> = {
        user_service_id: us.id,
        service_id: us.service_id,
        service_name: service?.name || service?.domain || "This company",
        domain: service?.domain ?? null,
        logo_url: service?.logo_url ?? null,
        category: service?.category ?? null,
        account_email: us.email,
        sender_provider: senderProviderFor(us.email_provider, us.email, senders),
        last_seen_at: us.last_seen_at,
        receiver: null,
    };
    const no = (code: IneligibleCode): Candidate => ({ ...base, eligible: false, code, reason: INELIGIBLE_REASON[code] });

    if (blocksNewRequest(existing)) return no("ALREADY_ACTIVE");
    const receiver = playbook?.deletion_email?.trim() ?? "";
    if (!receiver || !EMAIL_RE.test(receiver)) return no("NO_DELETION_EMAIL");
    const trust = emailTrust(playbook, service?.domain);
    if (trust === "dead") return no("EMAIL_DEAD");
    if (!canSendTo(trust)) return no("UNTRUSTED_EMAIL");
    if (!us.email) return no("NOT_GMAIL");
    const sender = senders.get(us.email.trim().toLowerCase());
    if (isProvider(us.email_provider)) {
        if (!sender || sender.provider !== us.email_provider) return no("SENDER_NOT_CONNECTED");
    } else {
        // Imported from a password manager: send from the connected mailbox with this address, if there is one
        if (!sender) return no("IMPORTED_NO_MAILBOX");
    }
    if (!sender.canSend) return no(sender.provider === "gmail" ? "GMAIL_SEND_NOT_ALLOWED" : "OUTLOOK_SEND_NOT_ALLOWED");
    return { ...base, receiver, eligible: true };
}

/** The accounts (owned by userId) with everything eligibility needs. Ids the user doesn't own are left out. */
export async function loadCandidates(supabase: SupabaseClient, userId: string, ids: string[]): Promise<Candidate[]> {
    if (ids.length === 0) return [];
    const { sources, senders, existing } = await loadCandidateInputs(supabase, userId, ids);
    const byId = new Map(sources.map((us) => [us.id, us]));
    // Keep the order the user picked them in
    return ids.filter((id) => byId.has(id)).map((id) => toCandidate(byId.get(id)!, senders, existing.get(id)));
}

/**
 * How many of the user's accounts GhostSweep could send a deletion request for right now (a contact
 * address we trust, a connected mailbox, nothing under way), leaving out `exclude`. Spam senders and
 * accounts the user chose to keep don't count. Used for "You have 26 more accounts waiting".
 */
export async function countSendableAccounts(supabase: SupabaseClient, userId: string, exclude: string[] = []): Promise<number> {
    const { sources, senders, existing } = await loadCandidateInputs(supabase, userId, null);
    const skip = new Set(exclude);
    return sources.filter((us) => !skip.has(us.id) && toCandidate(us, senders, existing.get(us.id)).eligible).length;
}

/** The accounts (all of the user's when ids is null), their mailboxes and existing requests. */
async function loadCandidateInputs(supabase: SupabaseClient, userId: string, ids: string[] | null) {
    let servicesQuery = supabase
        .from("user_services")
        .select(
            "id, service_id, email, email_provider, last_seen_at, services(id, name, domain, category, logo_url, service_deletion_playbooks(deletion_email, verified_at, email_status))",
        )
        .eq("user_id", userId);
    let requestsQuery = supabase.from("deletion_requests").select("user_service_id, status, deletion_method").eq("user_id", userId);
    if (ids) {
        servicesQuery = servicesQuery.in("id", ids);
        requestsQuery = requestsQuery.in("user_service_id", ids);
    } else {
        servicesQuery = servicesQuery
            .not("is_spam", "is", true)
            .not("is_whitelisted", "is", true)
            .or("status.is.null,status.neq.deleted")
            .range(0, 4999);
        requestsQuery = requestsQuery.range(0, 4999);
    }
    const [services, gmail, outlook, requests] = await Promise.all([
        servicesQuery,
        supabase.from("gmail_accounts").select("gmail_address, send_scope_granted_at").eq("user_id", userId),
        supabase.from("microsoft_accounts").select("outlook_address, send_scope_granted_at").eq("user_id", userId),
        requestsQuery,
    ]);
    if (services.error) throw services.error;
    if (gmail.error) throw gmail.error;
    if (outlook.error) throw outlook.error;
    if (requests.error) throw requests.error;

    const senders: Senders = new Map();
    for (const a of outlook.data ?? []) {
        if (a.outlook_address) senders.set(String(a.outlook_address).toLowerCase(), { provider: "outlook", canSend: !!a.send_scope_granted_at });
    }
    for (const a of gmail.data ?? []) {
        if (a.gmail_address) senders.set(String(a.gmail_address).toLowerCase(), { provider: "gmail", canSend: !!a.send_scope_granted_at });
    }
    const existing = new Map((requests.data ?? []).map((r) => [r.user_service_id as string, r]));
    return { sources: services.data as unknown as CandidateSource[], senders, existing };
}

// ─── Safety check ──────────────────────────────────────────────

export type Warning = { kind: "money" | "subscription" | "sensitive" | "recent"; message: string };

export type ValueForService = ValueRow & { service_id: string | null };

function dollars(cents: number) {
    return `$${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;
}

/** Reasons to think twice before deleting an account. Money comes from the Value Recovery data. */
export function safetyWarnings(c: Candidate, values: ValueForService[], now: Date): Warning[] {
    const warnings: Warning[] = [];
    const mine = values.filter((v) => c.service_id && v.service_id === c.service_id);

    const moneyCents = mine.filter((v) => isCounted(v) || isPossible(v)).reduce((s, v) => s + (Number(v.amount) || 0), 0);
    if (moneyCents > 0) {
        warnings.push({
            kind: "money",
            message: `You may have ${dollars(moneyCents)} in gift cards, credit or rewards with ${c.service_name}. Use it before the account is deleted: it's usually lost.`,
        });
    } else if (mine.some((v) => v.type !== "subscription" && (isCounted(v) || isPossible(v)))) {
        warnings.push({ kind: "money", message: `You may have gift cards, credit or rewards with ${c.service_name}. Use them before the account is deleted.` });
    }

    if (mine.some((v) => isCountedSubscription(v) || isPossibleSubscription(v))) {
        warnings.push({
            kind: "subscription",
            message: `You seem to have an active subscription with ${c.service_name}. Cancel it first, or check it ends when the account does.`,
        });
    }

    if (c.category && SENSITIVE_CATEGORIES.includes(c.category)) {
        warnings.push({
            kind: "sensitive",
            message: `This is a ${c.category} account. Make sure you don't need it for records, taxes, health or work before it's gone.`,
        });
    }

    if (c.last_seen_at) {
        const days = Math.floor((now.getTime() - new Date(c.last_seen_at).getTime()) / DAY_MS);
        if (days >= 0 && days <= RECENT_USE_DAYS) {
            warnings.push({
                kind: "recent",
                message:
                    days === 0
                        ? `${c.service_name} emailed you today, so you may still use this account.`
                        : `${c.service_name} emailed you ${days} day${days === 1 ? "" : "s"} ago, so you may still use this account.`,
            });
        }
    }
    return warnings;
}

// ─── Drafts ────────────────────────────────────────────────────

export type Profile = { full_name: string | null; country: string | null; region: string | null };

export async function loadProfile(supabase: SupabaseClient, userId: string): Promise<Profile> {
    const { data } = await supabase.from("deletion_profiles").select("full_name, country, region").eq("user_id", userId).maybeSingle();
    return { full_name: data?.full_name ?? null, country: data?.country ?? null, region: data?.region ?? null };
}

export function draftFor(c: Candidate, profile: Profile): DeletionEmail {
    return buildDeletionEmail({
        serviceName: c.service_name,
        accountEmail: c.account_email,
        fullName: profile.full_name,
        country: profile.country,
        region: profile.region,
    });
}

/** The exact consent the user ticks; stored with each consent record. */
export const CONSENT_TEXT = "I authorise GhostSweep to send these requests from my email on my behalf.";
const AUTO_FOLLOW_UP_CONSENT =
    " If a company hasn't confirmed by its deadline, I also authorise GhostSweep to send one follow-up in the same thread.";

/** What the user agrees to when queueing. With automatic follow-ups (Pro), it covers the follow-up too. */
export function consentText(autoFollowUp: boolean): string {
    return autoFollowUp ? CONSENT_TEXT + AUTO_FOLLOW_UP_CONSENT : CONSENT_TEXT;
}

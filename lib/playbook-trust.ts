// How far we trust a playbook's deletion address before GhostSweep sends to it for the user.
// Generated addresses can be invented (customercare@ae.com for a UAE bank), so an address on
// another domain needs a person's check or a real reply first. Safe for client components.
import { tenantOf } from "./tenant-platforms";

export type EmailTrust =
    | "verified" // a person checked it against the service's own pages
    | "confirmed" // a real request to it got a human answer
    | "on_domain" // same registrable domain as the service
    | "unverified" // another domain, unchecked: the user can still send it themselves
    | "dead"; // bounced, or said it doesn't take these requests

export type PlaybookTrustFields = {
    deletion_email: string | null;
    verified_at: string | null;
    email_status: string | null;
};

// Second-level labels used under country TLDs: example.co.uk, example.com.au
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "gov", "ac", "edu", "or", "ne", "go", "gob", "nic"]);

/**
 * "mail.example.co.uk" -> "example.co.uk". Heuristic; matches ghostsweep-api src/utils/playbook-quality.ts.
 * A customer's subdomain on a platform is its own site: "acme.zendesk.com" stays "acme.zendesk.com".
 */
export function registrableDomain(host: string | null | undefined): string | null {
    const h = host?.trim().toLowerCase().replace(/^\.+|\.+$/g, "");
    if (!h) return null;
    const tenant = tenantOf(h);
    if (tenant) return tenant.domain;
    const parts = h.split(".");
    if (parts.length <= 2) return h;
    const keep = parts[parts.length - 1].length === 2 && SECOND_LEVEL.has(parts[parts.length - 2]) ? 3 : 2;
    return parts.slice(-keep).join(".");
}

export function emailTrust(playbook: PlaybookTrustFields | null | undefined, serviceDomain: string | null | undefined): EmailTrust | null {
    const email = playbook?.deletion_email?.trim().toLowerCase();
    if (!playbook || !email) return null;
    if (playbook.email_status === "bounced" || playbook.email_status === "unmonitored") return "dead";
    if (playbook.verified_at) return "verified";
    if (playbook.email_status === "confirmed") return "confirmed";
    const emailDomain = registrableDomain(email.slice(email.lastIndexOf("@") + 1));
    const service = registrableDomain(serviceDomain?.replace(/^https?:\/\//, "").split("/")[0]);
    return emailDomain && service && emailDomain === service ? "on_domain" : "unverified";
}

/** GhostSweep only sends on the user's behalf to addresses it has a reason to trust. */
export function canSendTo(trust: EmailTrust | null): boolean {
    return trust === "verified" || trust === "confirmed" || trust === "on_domain";
}

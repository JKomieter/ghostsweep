// How this user's own accounts get deleted, said before they pay: how many requests GhostSweep can send,
// how many have a deletion page, and that the rest are done by hand. People took "deletion" to mean we
// close every account for them. Safe for client components.
import { isAccountRow } from "@/lib/account-risk";
import { deletionRoute, type RoutePlaybook } from "@/lib/deletion-route";
import { protectedReason } from "@/lib/protected-senders";
import type { ServiceCountRow } from "@/lib/user-counts";

type Service = { category: string | null; domain?: string | null; service_deletion_playbooks?: RoutePlaybook | RoutePlaybook[] | null };
export type DeletionMixRow = Omit<ServiceCountRow, "services"> & {
    /** The connected inbox it was found in; none for a password-manager import, which we may not be able to send from */
    email_provider?: string | null;
    services: Service | Service[] | null;
};

export interface DeletionMix {
    /** GhostSweep can email the request */
    send: number;
    /** Deleted on the company's own page, which we link to */
    website: number;
    /** Written steps, or an address the user writes to */
    byHand: number;
}

const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

/** Accounts they might delete: not kept, already deleted or requested, or a bank, school or similar. */
export function countDeletionMix(rows: DeletionMixRow[], requested: Set<string>): DeletionMix {
    const mix: DeletionMix = { send: 0, website: 0, byHand: 0 };
    for (const row of rows) {
        const service = one(row.services);
        if (!isAccountRow(row, service) || requested.has(row.id) || row.is_whitelisted || row.status === "deleted" || protectedReason(service)) continue;
        const playbook = one(service?.service_deletion_playbooks);
        const route = deletionRoute(playbook, service?.domain);
        if (route === "send" && row.email_provider) mix.send++;
        else if (playbook?.deletion_url) mix.website++;
        else mix.byHand++;
    }
    return mix;
}

const n = (v: number) => v.toLocaleString("en-US");

/** Null with no accounts to delete. `busterRequests`: how many the plan being bought includes, when it has a limit. */
export function deletionMixText(mix: DeletionMix | null | undefined, busterRequests?: number): { title: string; body: string } | null {
    if (!mix || mix.send + mix.website + mix.byHand === 0) return null;
    const { send, website, byHand } = mix;
    const page = `${send > 0 ? `Another ${n(website)}` : n(website)} ${website === 1 ? "has" : "have"} a deletion page we link you to.`;
    const rest = send + website > 0 ? "For the rest, you get written steps to follow." : "You get written steps to follow for each one.";
    return {
        title:
            send > 0
                ? `We can send the deletion request for ${n(send)} of your accounts`
                : "You delete these accounts yourself, with our steps",
        body: [busterRequests !== undefined && send > busterRequests ? `This pass includes ${n(busterRequests)} of them.` : null, website > 0 ? page : null, byHand > 0 ? rest : null, "Each company decides how accounts are deleted, so we can't close them all for you."].filter(Boolean).join(" "),
    };
}

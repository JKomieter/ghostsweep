// How an account gets deleted, so the app can say it plainly on every account.
// Uses the same trust rules as the send route (lib/playbook-trust.ts), so a label never
// promises a send the route would refuse. Safe for client components.
import { canSendTo, emailTrust, type PlaybookTrustFields } from "./playbook-trust";

export type DeletionRoute =
    | "send" // GhostSweep emails the request from the user's Gmail and follows up
    | "website" // the user deletes it on the service's own deletion page
    | "email_yourself" // there's an address, but not one we can vouch for: the user sends it
    | "steps"; // no page or address found: written steps only

export type RoutePlaybook = PlaybookTrustFields & { deletion_url: string | null };

export function deletionRoute(playbook: RoutePlaybook | null | undefined, serviceDomain: string | null | undefined): DeletionRoute {
    if (!playbook) return "steps";
    const trust = emailTrust(playbook, serviceDomain);
    if (canSendTo(trust)) return "send";
    if (playbook.deletion_url) return "website";
    if (playbook.deletion_email && trust !== "dead") return "email_yourself";
    return "steps";
}

export const DELETION_ROUTE_LABELS: Record<DeletionRoute, { short: string; title: string; description: string }> = {
    send: {
        short: "We send it",
        title: "GhostSweep can send this request for you",
        description: "We email the deletion request from your Gmail, follow up if they don't answer, and track their reply.",
    },
    website: {
        short: "Delete on their site",
        title: "Delete it on their website",
        description: "This company handles deletion on its own site. Open the page, sign in and follow the steps below.",
    },
    email_yourself: {
        short: "Email them yourself",
        title: "Email them yourself",
        description: "We found an address but haven't confirmed it's the right one, so we won't send to it for you. Copy the request and send it from your own inbox.",
    },
    steps: {
        short: "Follow the steps",
        title: "Follow the steps",
        description: "We haven't found a deletion page or address for this company yet. These steps are the best route we know.",
    },
};

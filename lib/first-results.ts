// What someone who just paid should do when their first scan hasn't finished. Since August, people who paid before
// seeing any results mostly cancelled the same day: the page sent them to an account list that was still empty.
// Safe for client components.

export type FirstScanStep = "scanning" | "scan" | "connect" | "failed";

export function firstScanStep(s: { anyActive: boolean; status: string | null; inboxes: number }): FirstScanStep {
    if (s.anyActive || s.status === "pending" || s.status === "processing") return "scanning";
    if (s.inboxes === 0) return "connect";
    return s.status === "failed" ? "failed" : "scan";
}

/** The "What to do next" list before the first results. */
export const BEFORE_FIRST_RESULTS = [
    "Let your first scan finish. It usually takes 5 to 25 minutes, and you can close this page.",
    "We'll email you when it's done. Your riskiest accounts come first.",
    "Approve your first deletion requests. We send them from your inbox and track the replies.",
];

export const WITH_RESULTS = [
    "Go to your accounts list and start cleaning up the highest-risk services.",
    "Tick the accounts you don’t use and send deletion requests: we send them from your inbox and track the replies.",
    "If your plan doesn’t update in 1–2 minutes, refresh the dashboard.",
];

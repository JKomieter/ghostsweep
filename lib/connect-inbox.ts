// Every "Connect" and "Reconnect" button goes through /dashboard/connect first. That page shows the read
// permission to allow on Google's or Microsoft's screen, because a scan can't run without it and it's easy
// to miss. The OAuth callbacks send people back there when the permission wasn't given.

export type InboxProvider = "gmail" | "outlook";
/**
 * missing: signed in without allowing us to read email. denied: closed or declined the permission screen.
 * no_inbox: a Google account that uses another address (Yahoo, iCloud...), so it has no Gmail to read.
 */
export type ConnectProblem = "missing" | "denied" | "no_inbox";

/** The connect page for a provider, or for what went wrong the last time. */
export function connectInboxUrl(provider: InboxProvider, problem?: ConnectProblem): string {
    const params = new URLSearchParams({ provider, ...(problem ? { problem } : {}) });
    return `/dashboard/connect?${params}`;
}

/** The inbox someone most likely has, from their address. null: not a Gmail or Microsoft address. */
export function likelyProvider(email: string | null | undefined): InboxProvider | null {
    const domain = email?.split("@")[1]?.toLowerCase() ?? "";
    if (/^(gmail|googlemail)\.com$/.test(domain)) return "gmail";
    return /^(outlook|hotmail|live|msn)\.[a-z.]+$/.test(domain) ? "outlook" : null;
}

/** Which inbox a failed scan's message is about. The messages name Gmail or Outlook. */
export function providerFromScanError(message: string | null | undefined): InboxProvider {
    return /outlook|microsoft/i.test(message ?? "") ? "outlook" : "gmail";
}

/** A failed scan because we were never allowed to read the inbox, as opposed to access that expired. */
export function isMissingReadPermission(message: string | null | undefined): boolean {
    return /permission/i.test(message ?? "");
}

/** A failed scan because the Google account has no Gmail inbox. Reconnecting it can't help. */
export function isNoInboxError(message: string | null | undefined): boolean {
    return /no gmail inbox/i.test(message ?? "");
}

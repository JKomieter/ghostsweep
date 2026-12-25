// Every "Connect" and "Reconnect" button goes through /dashboard/connect first. That page shows the read
// permission to allow on Google's or Microsoft's screen, because a scan can't run without it and it's easy
// to miss. The OAuth callbacks send people back there when the permission wasn't given.

export type InboxProvider = "gmail" | "outlook";
/** missing: signed in without allowing us to read email. denied: closed or declined the permission screen. */
export type ConnectProblem = "missing" | "denied";

/** The connect page for a provider, or for what went wrong the last time. */
export function connectInboxUrl(provider: InboxProvider, problem?: ConnectProblem): string {
    const params = new URLSearchParams({ provider, ...(problem ? { problem } : {}) });
    return `/dashboard/connect?${params}`;
}

/** Which inbox a failed scan's message is about. The messages name Gmail or Outlook. */
export function providerFromScanError(message: string | null | undefined): InboxProvider {
    return /outlook|microsoft/i.test(message ?? "") ? "outlook" : "gmail";
}

/** A failed scan because we were never allowed to read the inbox, as opposed to access that expired. */
export function isMissingReadPermission(message: string | null | undefined): boolean {
    return /permission/i.test(message ?? "");
}

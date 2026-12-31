// Gmail OAuth scopes. The normal connect asks only to read (gmail.readonly). Sending a deletion request
// from Gmail goes through the same flow once more with ?purpose=send, which adds gmail.send; the callback
// records the grant in gmail_accounts.send_scope_granted_at. Same model as Outlook (utils/microsoft-oauth.ts).

export const GMAIL_SEND = "https://www.googleapis.com/auth/gmail.send";
export const GMAIL_READ = "https://www.googleapis.com/auth/gmail.readonly";
export const GMAIL_READ_SCOPES = [
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
    GMAIL_READ,
];
export const GMAIL_SEND_SCOPES = [...GMAIL_READ_SCOPES, GMAIL_SEND];
/** Short-lived cookie that carries the send flow's address and return path to the callback. */
export const GMAIL_SEND_COOKIE = "gmail_oauth_send";

/** Whether Google's token response grants gmail.send (scopes are space-separated URLs). */
export function grantsGmailSend(scope: string | null | undefined): boolean {
    return (scope ?? "").split(/\s+/).includes(GMAIL_SEND);
}

/**
 * Whether Google's token response lets us read the inbox. People can sign in and leave that box unticked.
 * No scope at all means everything asked for was granted (RFC 6749, 5.1).
 */
export function grantsGmailRead(scope: string | null | undefined): boolean {
    return !scope || scope.split(/\s+/).includes(GMAIL_READ);
}

/** Where the dashboard should send someone to allow sending from a Gmail address. */
export function allowGmailSendUrl(address: string, returnTo: string): string {
    const params = new URLSearchParams({ purpose: "send", login_hint: address, return_to: returnTo });
    return `/api/google/oauth/start?${params}`;
}

/**
 * Whether this Google account has a Gmail inbox. One made with a Yahoo or iCloud address doesn't, and Google
 * then answers every Gmail request with "Mail service not enabled". Only that answer counts as no: a slow or
 * failing check must not stop someone from connecting a real inbox.
 */
export async function hasGmailInbox(accessToken: string | null | undefined): Promise<boolean> {
    if (!accessToken) return true;
    try {
        const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(5000),
        });
        return res.ok || !/mail service not enabled/i.test(await res.text());
    } catch {
        return true;
    }
}

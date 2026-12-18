// Gmail OAuth scopes. The normal connect asks only to read (gmail.readonly). Sending a deletion request
// from Gmail goes through the same flow once more with ?purpose=send, which adds gmail.send; the callback
// records the grant in gmail_accounts.send_scope_granted_at. Same model as Outlook (utils/microsoft-oauth.ts).

export const GMAIL_SEND = "https://www.googleapis.com/auth/gmail.send";
export const GMAIL_READ_SCOPES = [
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/gmail.readonly",
];
export const GMAIL_SEND_SCOPES = [...GMAIL_READ_SCOPES, GMAIL_SEND];
/** Short-lived cookie that carries the send flow's address and return path to the callback. */
export const GMAIL_SEND_COOKIE = "gmail_oauth_send";

/** Whether Google's token response grants gmail.send (scopes are space-separated URLs). */
export function grantsGmailSend(scope: string | null | undefined): boolean {
    return (scope ?? "").split(/\s+/).includes(GMAIL_SEND);
}

/** Where the dashboard should send someone to allow sending from a Gmail address. */
export function allowGmailSendUrl(address: string, returnTo: string): string {
    const params = new URLSearchParams({ purpose: "send", login_hint: address, return_to: returnTo });
    return `/api/google/oauth/start?${params}`;
}

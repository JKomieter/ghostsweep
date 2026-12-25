// Redirect URI for the Outlook (Microsoft identity platform) OAuth flow.
// It must be on the same host the user started on, or the HttpOnly state cookie set on that host
// isn't sent to the callback. Only fixed, pre-registered URIs are ever used (each one is registered
// as an exact-match redirect URI in the Azure app registration); unknown hosts fall back to the
// canonical one, so the value can never be influenced by request headers.
const REGISTERED_ORIGINS =
    process.env.NODE_ENV === "production"
        ? ["https://www.ghostsweep.com", "https://ghostsweep.com"]
        : ["http://localhost:3000"];

const CALLBACK_PATH = "/api/microsoft/oauth/callback";

export function microsoftRedirectUri(requestOrigin: string): string {
    const origin = REGISTERED_ORIGINS.includes(requestOrigin) ? requestOrigin : REGISTERED_ORIGINS[0];
    return `${origin}${CALLBACK_PATH}`;
}

// ─── Sending (deletion requests v2) ────────────────────────────
// The normal connect asks only for Mail.Read. Users who send a deletion request from Outlook go through the
// same flow once more with ?purpose=send, which adds Mail.Send; the callback records the grant in
// microsoft_accounts.send_scope_granted_at.

export const MICROSOFT_READ_SCOPE = "email User.Read Mail.Read openid profile offline_access";
export const MICROSOFT_SEND_SCOPE = `${MICROSOFT_READ_SCOPE} Mail.Send`;
/** Short-lived cookie that carries the send flow's address and return path to the callback. */
export const MICROSOFT_SEND_COOKIE = "microsoft_oauth_send";

/** Whether the token response's scopes include Mail.Send (Microsoft returns them as full URLs or short names). */
export function grantsMailSend(scope: string | null | undefined): boolean {
    return (scope ?? "").split(/\s+/).some((s) => /(^|\/)Mail\.Send$/i.test(s));
}

/**
 * Whether the token response lets us read the inbox (Mail.Read, or Mail.ReadWrite which includes it).
 * No scope at all means everything asked for was granted (RFC 6749, 5.1).
 */
export function grantsMailRead(scope: string | null | undefined): boolean {
    return !scope || scope.split(/\s+/).some((s) => /(^|\/)Mail\.Read(Write)?$/i.test(s));
}

/** A same-site path to come back to after the send flow. Anything else falls back to the dashboard. */
export function safeReturnTo(path: string | null | undefined): string {
    if (!path || !path.startsWith("/") || path.startsWith("//") || path.includes("\\") || /[\r\n]/.test(path)) return "/dashboard";
    return path.slice(0, 500);
}

/** Where the dashboard should send someone to allow sending from an Outlook address. */
export function allowOutlookSendUrl(address: string, returnTo: string): string {
    const params = new URLSearchParams({ purpose: "send", login_hint: address, return_to: returnTo });
    return `/api/microsoft/oauth?${params}`;
}

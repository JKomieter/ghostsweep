// Server-only: an access token for one specific connected Gmail address.
// Users can connect several Gmail accounts, and a deletion request (and its follow-ups) must come
// from the mailbox the service account is registered to: Gmail thread IDs belong to one mailbox.
import type { SupabaseClient } from "@supabase/supabase-js";
import { refreshAccessToken, tokenStillValid } from "@/utils/refresh_access_token";
import { decryptToken, encryptToken } from "@/utils/token_crypto";

export type GmailSenderErrorCode = "SENDER_NOT_CONNECTED" | "RECONNECT_GMAIL" | "GMAIL_SEND_NOT_ALLOWED";

export class GmailSenderError extends Error {
    constructor(public code: GmailSenderErrorCode, message: string) {
        super(message);
        this.name = "GmailSenderError";
    }
}

export async function getGmailSender(supabase: SupabaseClient, userId: string, address: string) {
    const { data: accounts, error } = await supabase
        .from("gmail_accounts")
        .select("gmail_address, access_token_encrypted, refresh_token_encrypted, token_expires_at, send_scope_granted_at")
        .eq("user_id", userId);

    if (error) throw error;

    const account = (accounts ?? []).find(
        (a) => a.gmail_address?.toLowerCase() === address.trim().toLowerCase(),
    );
    if (!account) {
        throw new GmailSenderError("SENDER_NOT_CONNECTED", `${address} isn't connected to GhostSweep.`);
    }
    // Connecting asks to read only; sending needs the user to allow it once (utils/google-oauth.ts)
    if (!account.send_scope_granted_at) {
        throw new GmailSenderError("GMAIL_SEND_NOT_ALLOWED", `Allow GhostSweep to send from ${account.gmail_address} to send this request.`);
    }

    let accessToken: string;
    try {
        accessToken = decryptToken(account.access_token_encrypted);
        if (tokenStillValid(account.token_expires_at)) {
            return { gmailAddress: account.gmail_address as string, accessToken };
        }

        const refreshed = await refreshAccessToken(decryptToken(account.refresh_token_encrypted));
        accessToken = refreshed.access_token;
        const expiresAt = new Date(Date.now() + Number(refreshed.expires_in) * 1000).toISOString();

        await supabase
            .from("gmail_accounts")
            .update({ access_token_encrypted: encryptToken(accessToken), token_expires_at: expiresAt })
            .eq("user_id", userId)
            .eq("gmail_address", account.gmail_address);
    } catch (e) {
        console.error("Gmail token decrypt/refresh failed:", e);
        throw new GmailSenderError("RECONNECT_GMAIL", `Reconnect ${account.gmail_address} to send from it.`);
    }

    return { gmailAddress: account.gmail_address as string, accessToken };
}

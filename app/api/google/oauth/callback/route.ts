import { createClient } from "@/utils/supabase/server";
import { encryptToken } from "@/utils/token_crypto";
import { google } from "googleapis";
import { type NextRequest, NextResponse } from "next/server";
import { clearOAuthStateCookie, oauthStateMatches } from "@/utils/oauth-state";
import { safeError } from "@/utils/safe-error";
import { isFirstInboxConnection } from "@/utils/first-inbox";
import { GMAIL_SEND_COOKIE, grantsGmailRead, grantsGmailSend, hasGmailInbox } from "@/utils/google-oauth";
import { safeReturnTo } from "@/utils/microsoft-oauth";
import { connectInboxUrl } from "@/lib/connect-inbox";

// The state cookies are single-use: cleared on every response, whatever the outcome
export async function GET(request: NextRequest) {
    const res = clearOAuthStateCookie(await handleCallback(request), "gmail_oauth_state");
    return clearOAuthStateCookie(res, GMAIL_SEND_COOKIE);
}

/** Set by /api/google/oauth/start?purpose=send: the user is allowing GhostSweep to send from this address. */
function readSendFlow(request: NextRequest): { address: string; returnTo: string } | null {
    const raw = request.cookies.get(GMAIL_SEND_COOKIE)?.value;
    if (!raw) return null;
    try {
        const v = JSON.parse(raw);
        return { address: String(v?.address ?? "").toLowerCase(), returnTo: safeReturnTo(v?.returnTo) };
    } catch {
        return null;
    }
}

/** Back to the page the send flow started on, with the result for it to show. */
function sendFlowRedirect(request: NextRequest, returnTo: string, result: "allowed" | "denied" | "other_account") {
    const url = new URL(returnTo, request.nextUrl.origin);
    url.searchParams.set("gmail_send", result);
    return NextResponse.redirect(url);
}

async function handleCallback(request: NextRequest): Promise<NextResponse> {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
        const url = request.nextUrl.clone()
        url.pathname = '/dashboard'
        url.search = ''
        url.searchParams.set('google_oauth_error', '1');
        return NextResponse.redirect(url)
    }

    const { searchParams } = new URL(request.url);
    const code = searchParams.get("code") || "";
    const returnedState = searchParams.get("state") || "";

    // 1. Read the state we stored earlier
    const cookieState = request.cookies.get("gmail_oauth_state")?.value;

    // 2. Verify state
    if (!oauthStateMatches(cookieState, returnedState)) {
        const url = request.nextUrl.clone()
        url.pathname = '/dashboard'
        url.search = ''
        url.searchParams.set('google_oauth_error', '1');
        return NextResponse.redirect(url)
    }

    const sendFlow = readSendFlow(request);

    // The user closed or declined Google's consent screen
    if (sendFlow && (searchParams.get("error") || !code)) {
        return sendFlowRedirect(request, sendFlow.returnTo, "denied");
    }
    if (searchParams.get("error") || !code) {
        return NextResponse.redirect(new URL(connectInboxUrl("gmail", "denied"), request.nextUrl.origin));
    }

    try {
        const clientId = process.env.GOOGLE_CLIENT_ID!;
        const clientSecret = process.env.GOOGLE_CLIENT_SECRET!;
        const redirectUri = process.env.NODE_ENV === "production" ? process.env.GOOGLE_REDIRECT_URI! : process.env.GOOGLE_REDIRECT_URI_DEV!;

        const oauth2Client = new google.auth.OAuth2(
            clientId,
            clientSecret,
            redirectUri,
        );

        // 3. Exchange code for tokens
        const { tokens } = await oauth2Client.getToken(code);
        oauth2Client.setCredentials(tokens);

        // 4. Get the email of the authenticated user
        const oauth2 = google.oauth2("v2");
        const { data: userInfo } = await oauth2.userinfo.get({
            auth: oauth2Client,
        });

        const accessTokenEnc = encryptToken(tokens.access_token || "");
        // Only encrypt refresh token if Google returned one (they only return it on first consent)
        const refreshTokenEnc = tokens.refresh_token ? encryptToken(tokens.refresh_token) : "";
        // gmail.send is only requested when the user first sends a deletion request (?purpose=send).
        // include_granted_scopes returns earlier grants too, so a normal reconnect keeps it; a token
        // without it can't send, so the grant is cleared to match.
        const canSend = grantsGmailSend(tokens.scope);
        const sendScopeGrantedAt = canSend ? new Date().toISOString() : null;

        // 5. Check if this Gmail account already exists
        const { data: existingAccount } = await supabase
            .from("gmail_accounts")
            .select("user_id, refresh_token_encrypted")
            .eq("gmail_address", userInfo.email!)
            .single();

        // Signed in but didn't allow reading: every scan would fail, so don't save it (or replace a token that
        // works). Show them which permission to allow instead. The send flow reports its own result below.
        if (!grantsGmailRead(tokens.scope) && !(sendFlow && existingAccount)) {
            return NextResponse.redirect(new URL(connectInboxUrl("gmail", "missing"), request.nextUrl.origin));
        }

        // A Google account that uses a Yahoo or iCloud address: allowed, but there's no Gmail inbox to scan.
        // Say so now, before they start a scan or pay for one.
        if (!sendFlow && !(await hasGmailInbox(tokens.access_token))) {
            return NextResponse.redirect(new URL(connectInboxUrl("gmail", "no_inbox"), request.nextUrl.origin));
        }

        let error = null;
        let isFirstInbox = false;

        if (existingAccount) {
            // Account exists - check if it belongs to this user
            if (existingAccount.user_id === user.id) {
                // Update tokens for the same user
                // Only update refresh_token if Google returned a new one, otherwise keep existing
                const updateData: Record<string, string | null> = {
                    access_token_encrypted: accessTokenEnc,
                    token_expires_at: tokens.expiry_date
                        ? new Date(tokens.expiry_date).toISOString()
                        : new Date().toISOString(),
                    send_scope_granted_at: sendScopeGrantedAt,
                };
                
                // Only overwrite refresh token if we got a new one from Google
                if (refreshTokenEnc) {
                    updateData.refresh_token_encrypted = refreshTokenEnc;
                }
                
                const { error: updateError } = await supabase
                    .from("gmail_accounts")
                    .update(updateData)
                    .eq("gmail_address", userInfo.email!);
                error = updateError;
            } else {
                // Account belongs to another user
                console.error("Gmail account already connected to another user");
                const url = request.nextUrl.clone()
                url.pathname = '/dashboard'
                url.search = ''
                url.searchParams.set('google_oauth_error', 'already_linked');
                return NextResponse.redirect(url)
            }
        } else {
            // New account - insert it
            // We might not get a refresh token if access_type is online, which is fine for transient scans
            // Checked before the insert: the user's first inbox ever counts as a signup for ad tracking
            isFirstInbox = await isFirstInboxConnection(supabase, user.id);
            const { error: insertError } = await supabase
                .from("gmail_accounts")
                .insert({
                    user_id: user.id,
                    gmail_address: userInfo.email!,
                    access_token_encrypted: accessTokenEnc,
                    refresh_token_encrypted: refreshTokenEnc,
                    token_expires_at: tokens.expiry_date
                        ? new Date(tokens.expiry_date).toISOString()
                        : new Date().toISOString(),
                    send_scope_granted_at: sendScopeGrantedAt,
                });
            error = insertError;
        }

        if (error) {
            console.error("Supabase upsert error:", error);
            const url = request.nextUrl.clone()
            url.pathname = '/dashboard'
            url.search = ''
            url.searchParams.set('google_oauth_error', '1');
            return NextResponse.redirect(url)
        }

        if (sendFlow && existingAccount) {
            const sameAddress = !sendFlow.address || sendFlow.address === String(userInfo.email).toLowerCase();
            return sendFlowRedirect(request, sendFlow.returnTo, !canSend ? "denied" : sameAddress ? "allowed" : "other_account");
        }

        // 6. Optionally clear the state cookie now that we’re done
        // Tell the dashboard which inbox just connected so it can offer to scan it straight away
        const successUrl = new URL("/dashboard", request.url);
        successUrl.searchParams.set("connected", "gmail");
        successUrl.searchParams.set("account", userInfo.email!);
        if (isFirstInbox) successUrl.searchParams.set("signup", "1");
        const res = NextResponse.redirect(successUrl);

        // Insert notification for Gmail
        const { error: notifyError } = await supabase
            .from("user_notifications")
            .insert({
                user_id: user.id,
                type: "gmail_connected",
                title: "Gmail connected",
                message: `Your Gmail account (${userInfo.email!}) is now securely connected to GhostSweep.`,
                metadata: {
                    gmail: userInfo.email!,
                },
            });
        if (notifyError) {
            console.error("Error creating notification:", notifyError);
        }

        return res;
    } catch (error) {
        // Summary only: the raw googleapis error includes the OAuth code and client secret
        console.error("Error during OAuth callback:", safeError(error));
        const url = request.nextUrl.clone()
        url.pathname = '/dashboard'
        url.search = ''
        url.searchParams.set('google_oauth_error', '1');
        return NextResponse.redirect(url)
    }
}
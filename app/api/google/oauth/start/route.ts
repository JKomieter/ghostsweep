import { createClient } from "@/utils/supabase/server";
import { google } from "googleapis";
import { NextResponse } from "next/server";
import crypto from "crypto";
import { GMAIL_READ_SCOPES, GMAIL_SEND_COOKIE, GMAIL_SEND_SCOPES } from "@/utils/google-oauth";
import { safeReturnTo } from "@/utils/microsoft-oauth";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(request: Request) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
        // This route is reached by a plain link, so send people to sign in rather than showing raw JSON
        return NextResponse.redirect(new URL("/login", request.url));
    }

    const clientId = process.env.GOOGLE_CLIENT_ID!;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET!;
    const redirectUri = process.env.NODE_ENV === "production" ? process.env.GOOGLE_REDIRECT_URI! : process.env.GOOGLE_REDIRECT_URI_DEV!;

    try {
        const oauth2Client = new google.auth.OAuth2(
            clientId,
            clientSecret,
            redirectUri,
        );
    
        // Generate a secure random state value.
        const state = crypto.randomBytes(32).toString("hex");

        // ?purpose=send: the user is sending their first deletion request from Gmail and agreed to let
        // GhostSweep send from this address. Only then is gmail.send requested; connecting asks to read only.
        const { searchParams } = new URL(request.url);
        const sending = searchParams.get("purpose") === "send";
        const hint = searchParams.get("login_hint")?.trim() ?? "";

        const url = oauth2Client.generateAuthUrl({
            access_type: "offline",
            // choose=1: the account they just used has no inbox, so don't let Google pick it again
            prompt: searchParams.get("choose") === "1" ? "select_account consent" : "consent",
            scope: sending ? GMAIL_SEND_SCOPES : GMAIL_READ_SCOPES,
            include_granted_scopes: true,
            state,
            ...(sending && EMAIL_RE.test(hint) ? { login_hint: hint } : {}),
        });
    
        // Set the state in a secure, short-lived cookie
        const res = NextResponse.redirect(url);
        res.cookies.set("gmail_oauth_state", state, {
            httpOnly: true,
            secure: true,
            sameSite: "lax",
            maxAge: 10 * 60, // 10 minutes
            path: "/",
        });
        // Always set, so a send flow abandoned earlier can't leak into a later normal connect
        res.cookies.set(
            GMAIL_SEND_COOKIE,
            sending ? JSON.stringify({ address: hint.toLowerCase(), returnTo: safeReturnTo(searchParams.get("return_to")) }) : "",
            { httpOnly: true, secure: true, sameSite: "lax", maxAge: sending ? 10 * 60 : 0, path: "/" },
        );

        return res;
    } catch (error) {
        console.error("Error generating OAuth URL:", error);
        // redirect to dashboard with error
        // NextResponse.redirect needs an absolute URL; a bare path throws and leaves the user on an error page
        return NextResponse.redirect(new URL('/dashboard?google_oauth_error=1', request.url));
    }
}
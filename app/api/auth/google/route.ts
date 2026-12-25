import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { SIGNUP_SOURCE_COOKIE, SIGNUP_SOURCE_MAX_AGE_SECONDS, signupSourceFromRef } from "@/lib/signup-source";

// Starts "Sign in with Google" on the server, so the PKCE code verifier is stored in an
// HttpOnly cookie and the session is created server-side in /api/auth/callback.
export async function GET(request: NextRequest) {
    const supabase = await createClient();

    const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
            redirectTo: `${request.nextUrl.origin}/api/auth/callback`,
        },
    });

    if (error || !data.url) {
        console.error("Google sign-in failed to start:", error?.message);
        return NextResponse.redirect(new URL("/login?error=oauth", request.url));
    }

    // Our query params don't survive Google, so the landing page a sign-up came from waits in a cookie
    // for /api/auth/callback. No source clears one left over from an earlier attempt.
    const cookieStore = await cookies();
    const source = signupSourceFromRef(request.nextUrl.searchParams.get("ref"));
    if (source) {
        cookieStore.set(SIGNUP_SOURCE_COOKIE, source, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/api/auth",
            maxAge: SIGNUP_SOURCE_MAX_AGE_SECONDS,
        });
    } else {
        cookieStore.delete({ name: SIGNUP_SOURCE_COOKIE, path: "/api/auth" });
    }

    return NextResponse.redirect(data.url);
}

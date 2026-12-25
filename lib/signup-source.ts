// Where a new user came from. /login?ref= carries customers' referral codes (50% off a friend's first
// payment), and landing pages use the same parameter: a ref listed here is a traffic source, never a
// referral code, so it shows no discount. It's saved on the new user as user_metadata.signup_source:
// email sign-ups send it with the form, Google sign-ups carry it through a short-lived cookie.

export const SIGNUP_SOURCES = ["saymine"] as const;
export type SignupSource = (typeof SIGNUP_SOURCES)[number];

export const SIGNUP_SOURCE_COOKIE = "signup_source";
/** Long enough to finish Google's sign-in screens. */
export const SIGNUP_SOURCE_MAX_AGE_SECONDS = 10 * 60;

/** The traffic source in a ref, or null when it's missing or anything else (such as a referral code). */
export function signupSourceFromRef(ref: string | null | undefined): SignupSource | null {
    const value = ref?.trim().toLowerCase();
    return SIGNUP_SOURCES.find((s) => s === value) ?? null;
}

/** The customer referral code in a ref, or null when it's missing or a traffic source. */
export function referralCodeFromRef(ref: string | null | undefined): string | null {
    return ref && !signupSourceFromRef(ref) ? ref : null;
}

/** Only accounts this sign-in just created get a source: an existing user signing in keeps theirs. */
export function shouldSaveSignupSource(
    user: { created_at: string; user_metadata?: Record<string, unknown> | null },
    now = new Date(),
): boolean {
    if (user.user_metadata?.signup_source) return false;
    return now.getTime() - new Date(user.created_at).getTime() < SIGNUP_SOURCE_MAX_AGE_SECONDS * 1000;
}

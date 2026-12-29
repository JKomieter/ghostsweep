// Carries an email typed into a public check over to the sign-up form. It never goes in the link:
// analytics and ad pixels read page addresses, and we tell people we don't save what they type.
// It stays in this browser tab and is removed as soon as the form reads it.

const KEY = "signup_email";

/** The email in what was typed, or null (the breach checker also takes domains). */
export function emailFrom(input: string): string | null {
    const value = input.trim();
    return /^\S+@\S+\.\S+$/.test(value) ? value : null;
}

/** Call when the visitor clicks through to sign up. */
export function rememberSignupEmail(input: string): void {
    const email = emailFrom(input);
    try {
        if (email) sessionStorage.setItem(KEY, email);
        else sessionStorage.removeItem(KEY);
    } catch {
        // Storage blocked: the visitor types it again
    }
}

/** The remembered email, once. */
export function takeSignupEmail(): string | null {
    try {
        const email = sessionStorage.getItem(KEY);
        sessionStorage.removeItem(KEY);
        return email;
    } catch {
        return null;
    }
}

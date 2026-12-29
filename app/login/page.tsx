"use client";

import {
    useState,
    type FormEvent,
    type Dispatch,
    type SetStateAction,
    useRef,
    useEffect,
    Suspense,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, MailIcon, Lock, Shield, Gift, Check, Circle, ArrowLeft, BadgeCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import Input from "@/components/ui/input";
import { Logo } from "@/svgs";
import { toast } from "sonner";
import { login, signup, resendConfirmation } from "./action";
import { Spinner } from "@/components/ui/spinner";
import Link from "next/link";
import HCaptcha from '@hcaptcha/react-hcaptcha'

// ✅ add your supabase client import (adjust path to your project)
import { consumePendingPlanPath, rememberPendingPlan } from "@/lib/pending-plan";
import { takeSignupEmail } from "@/lib/signup-email";
import { referralCodeFromRef, signupSourceFromRef } from "@/lib/signup-source";
import { PASSWORD_RULES } from "@/utils/password-policy";
import { trackFunnel } from "@/lib/analytics";

type Mode = "signin" | "signup" | "confirm";

// Optional: simple Google icon (no extra deps)
function GoogleIcon() {
    return (
        <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303C33.58 32.66 29.197 36 24 36c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.047 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.651-.389-3.917z" />
            <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.656 16.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.047 6.053 29.268 4 24 4c-7.682 0-14.344 4.337-17.694 10.691z" />
            <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.197l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.176 0-9.545-3.318-11.275-7.946l-6.52 5.025C9.505 39.556 16.227 44 24 44z" />
            <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a11.99 11.99 0 0 1-4.084 5.565l.003-.002 6.19 5.238C36.971 40.205 44 35 44 24c0-1.341-.138-2.651-.389-3.917z" />
        </svg>
    );
}

function OAuthDivider() {
    return (
        <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-foreground/5" />
            <span className="text-[11px] text-foreground/40">or</span>
            <div className="h-px flex-1 bg-foreground/5" />
        </div>
    );
}

function ContinueWithGoogleButton({ label, intent }: { label: string; intent: "signin" | "signup" }) {
    const [loading, setLoading] = useState(false);

    const handleGoogle = async () => {
        setLoading(true);
        trackFunnel({ name: "google_auth_started", props: { intent } });
        try {
            // Started server-side so the PKCE verifier and session cookies are HttpOnly
            const source = signupSourceFromRef(new URLSearchParams(window.location.search).get("ref"));
            window.location.href = source ? `/api/auth/google?ref=${source}` : "/api/auth/google";
        } catch (err) {
            console.error(err);
            toast.error("Google sign-in failed. Please try again.");
            setLoading(false);
        }
    };

    return (
        <Button
            type="button"
            variant="outline"
            className="h-11 w-full rounded-lg border-foreground/5 bg-foreground/2 text-foreground hover:bg-foreground/3 hover:border-foreground/10"
            onClick={handleGoogle}
            disabled={loading}
        >
            {loading ? (
                <span className="flex items-center gap-2">
                    <Spinner /> Redirecting…
                </span>
            ) : (
                <span className="flex items-center justify-center gap-2">
                    <GoogleIcon />
                    {label}
                </span>
            )}
        </Button>
    );
}

function SignInForm({
    email,
    setEmail,
}: {
    email: string;
    setEmail: Dispatch<SetStateAction<string>>;
}) {
    const router = useRouter();
    const [password, setPassword] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [shouldShowCaptcha, setShouldShowCaptcha] = useState(false);
    const [captchaToken, setCaptchaToken] = useState<string | null>(null);
    const captchaRef = useRef<HCaptcha>(null);

    const handleLogin = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setIsLoading(true);
        setErrorMessage(null);

        try {
            // Only attempt login if CAPTCHA is not required or if CAPTCHA is completed
            if (shouldShowCaptcha && !captchaToken) {
                setErrorMessage("Please complete the CAPTCHA verification.");
                setIsLoading(false);
                return;
            }

            const result = await login({ email, password, captchaToken });
            captchaRef.current?.resetCaptcha()
            if (!result.success) {
                setErrorMessage(result.error || "An unexpected error occurred. Please try again.");

                // Show CAPTCHA if backend indicates it's needed
                if (result.shouldShowCaptcha) {
                    setShouldShowCaptcha(true);
                    setCaptchaToken(null);
                }
                setIsLoading(false);
            } else {
                // Keep the button busy until the dashboard takes over
                router.push(consumePendingPlanPath() ?? "/dashboard");
            }
        } catch (error: unknown) {
            console.error("Login error:", error);
            setErrorMessage(
                error instanceof Error ? error.message : "An unexpected error occurred. Please try again."
            );
            setIsLoading(false);
        }
    };

    const needsConfirmation = errorMessage?.toLowerCase().includes("confirm your email") ?? false;

    return (
        <div className="space-y-5">
            {/* ✅ Google OAuth */}
            <ContinueWithGoogleButton label="Continue with Google" intent="signin" />
            <OAuthDivider />

            {/* ✅ Error Message Display */}
            {errorMessage && (
                <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 space-y-2">
                    <p className="text-sm text-red-600 dark:text-red-400">{errorMessage}</p>
                    {needsConfirmation && email && <ResendConfirmationButton email={email} />}
                </div>
            )}

            {/* ✅ Existing email+password form */}
            <form method="post" className="space-y-5" onSubmit={handleLogin}>
                <div className="space-y-2">
                    <label className="text-sm font-light text-foreground/70" htmlFor="email">
                        Email
                    </label>
                    <Input
                        id="email"
                        type="email"
                        placeholder="example@gmail.com"
                        value={email}
                        onChange={setEmail}
                        required
                        autoComplete="email"
                        className="h-11 rounded-lg border-foreground/5 bg-foreground/2 text-foreground placeholder:text-foreground/40 focus:border-primary focus:ring-primary/20"
                    />
                </div>

                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <label className="text-sm font-light text-foreground/70" htmlFor="password">
                            Password
                        </label>
                        <Link
                            href="/forgot_password"
                            className="text-xs text-primary hover:text-primary/80 transition"
                        >
                            Forgot password?
                        </Link>
                    </div>

                    <div className="relative">
                        <Input
                            id="password"
                            type={showPassword ? "text" : "password"}
                            placeholder="Enter your password"
                            value={password}
                            onChange={setPassword}
                            required
                            autoComplete="current-password"
                            className="h-11 rounded-lg border-foreground/5 bg-foreground/2 text-foreground placeholder:text-foreground/40 focus:border-primary focus:ring-primary/20 pr-10"
                        />
                        <PasswordVisibilityToggle shown={showPassword} onToggle={() => setShowPassword((prev) => !prev)} />
                    </div>
                </div>
                {/* Show CAPTCHA after multiple failed attempts */}
                {shouldShowCaptcha && (
                    <div className="flex justify-center">
                        <HCaptcha
                            ref={captchaRef}
                            sitekey={process.env.NEXT_PUBLIC_HCAPTCHA_SITEKEY!}
                            onVerify={(token) => {
                                setCaptchaToken(token)
                            }}
                        />
                    </div>
                )}
                <Button
                    type="submit"
                    className="h-11 w-full rounded-lg bg-foreground text-background text-sm font-light hover:bg-foreground/90 transition-all duration-200 hover:scale-[1.02] shadow-lg"
                    disabled={isLoading || (shouldShowCaptcha && !captchaToken)}
                >
                    {isLoading ? <Spinner /> : "Sign in"}
                </Button>

                <p className="text-center text-[11px] text-foreground/40 leading-relaxed">
                    By continuing, you agree to our{" "}
                    <Link
                        href="/terms"
                        className="text-foreground/60 hover:text-foreground transition underline-offset-2 hover:underline"
                    >
                        Terms of Service
                    </Link>{" "}
                    and{" "}
                    <Link
                        href="/privacy"
                        className="text-foreground/60 hover:text-foreground transition underline-offset-2 hover:underline"
                    >
                        Privacy Policy
                    </Link>
                    .
                </p>
            </form>
        </div>
    );
}

function PasswordVisibilityToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
    return (
        <button
            className="absolute inset-y-0 right-0 flex items-center pr-3"
            type="button"
            onClick={onToggle}
            aria-label={shown ? "Hide password" : "Show password"}
        >
            {shown ? (
                <EyeOff className="h-4 w-4 text-foreground/40 hover:text-foreground/60 transition" />
            ) : (
                <Eye className="h-4 w-4 text-foreground/40 hover:text-foreground/60 transition" />
            )}
        </button>
    );
}

function PasswordRules({ password }: { password: string }) {
    return (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1" aria-label="Password requirements">
            {PASSWORD_RULES.map((rule) => {
                const ok = rule.test(password);
                return (
                    <li
                        key={rule.label}
                        className={`flex items-center gap-1.5 text-[11px] transition-colors ${
                            ok ? "text-emerald-700 dark:text-emerald-400" : "text-foreground/50"
                        }`}
                    >
                        {ok ? <Check className="h-3 w-3" /> : <Circle className="h-3 w-3" />}
                        {rule.label}
                    </li>
                );
            })}
        </ul>
    );
}

function ResendConfirmationButton({ email }: { email: string }) {
    const [state, setState] = useState<"idle" | "sending" | "sent">("idle");

    const resend = async () => {
        setState("sending");
        const { error } = await resendConfirmation({ email });
        if (error) {
            toast.error("Couldn't resend the email", {
                description: error.toLowerCase().includes("rate")
                    ? "Please wait a minute before trying again."
                    : "Please try again in a moment, or contact support@ghostsweep.com.",
            });
            setState("idle");
            return;
        }
        toast.success("Confirmation email sent", { description: `Check ${email} (and your spam folder).` });
        setState("sent");
    };

    return (
        <button
            type="button"
            onClick={resend}
            disabled={state !== "idle"}
            className="text-xs font-medium text-primary hover:text-primary/80 underline underline-offset-2 transition disabled:opacity-60 disabled:no-underline"
        >
            {state === "sending" ? "Sending…" : state === "sent" ? "Email sent" : "Resend confirmation email"}
        </button>
    );
}

function SignUpForm({
    email,
    setEmail,
    setMode,
}: {
    email: string;
    setEmail: Dispatch<SetStateAction<string>>;
    setMode: Dispatch<SetStateAction<Mode>>;
}) {
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [captchaToken, setCaptchaToken] = useState<string | null>(null);
    const captchaRef = useRef<HCaptcha>(null);

    const passwordOk = PASSWORD_RULES.every((rule) => rule.test(password));
    const mismatch = confirmPassword.length > 0 && confirmPassword !== password;
    const alreadyRegistered = errorMessage?.toLowerCase().includes("already registered") ?? false;

    const handleSignup = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setErrorMessage(null);

        const ref = new URLSearchParams(window.location.search).get("ref");
        if (typeof window !== "undefined") {
            try {
                const referralCode = referralCodeFromRef(ref);
                if (referralCode) {
                    localStorage.setItem("referral_code", referralCode);
                }
            } catch {
                // Ignore localStorage/query parsing errors
            }
        }

        if (!passwordOk) {
            setErrorMessage("Your password doesn't meet all the requirements yet.");
            return;
        }

        if (password !== confirmPassword) {
            setErrorMessage("Passwords do not match.");
            return;
        }

        if (!captchaToken) {
            setErrorMessage("Please complete the verification check above.");
            return;
        }

        setIsLoading(true);

        try {
            const result = await signup({ email, password, captchaToken, ref });
            captchaRef.current?.resetCaptcha()
            setCaptchaToken(null);
            if (!result.success) {
                setErrorMessage(result.error || "An error occurred during signup. Please try again.");
            } else {
                trackFunnel({ name: "signup_submitted", props: { method: "email" } });
                setMode("confirm");
            }
        } catch (error) {
            console.error("Signup error:", error);
            setErrorMessage(
                error instanceof Error ? error.message : "An error occurred during signup. Please try again."
            );
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="space-y-5">
            {/* ✅ Google OAuth for signup too */}
            <ContinueWithGoogleButton label="Sign up with Google" intent="signup" />
            <OAuthDivider />

            {/* ✅ Error Message Display */}
            {errorMessage && (
                <div role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 space-y-2">
                    <p className="text-sm text-red-700 dark:text-red-300">{errorMessage}</p>
                    {alreadyRegistered && (
                        <button
                            type="button"
                            onClick={() => setMode("signin")}
                            className="text-xs font-medium text-primary hover:text-primary/80 underline underline-offset-2"
                        >
                            Sign in with {email || "this email"} instead
                        </button>
                    )}
                </div>
            )}

            {/* ✅ Existing signup form */}
            <form method="post" className="space-y-5" onSubmit={handleSignup}>
                <div className="space-y-2">
                    <label className="text-sm font-light text-foreground/70" htmlFor="email">
                        Email
                    </label>
                    <Input
                        id="email"
                        type="email"
                        placeholder="example@gmail.com"
                        value={email}
                        onChange={setEmail}
                        required
                        autoComplete="email"
                        className="h-11 rounded-lg border-foreground/5 bg-foreground/2 text-foreground placeholder:text-foreground/40 focus:border-primary focus:ring-primary/20"
                    />
                </div>

                <div className="space-y-2">
                    <label className="text-sm font-light text-foreground/70" htmlFor="password">
                        Password
                    </label>
                    <div className="relative">
                        <Input
                            id="password"
                            type={showPassword ? "text" : "password"}
                            placeholder="Create a strong password"
                            value={password}
                            onChange={setPassword}
                            required
                            autoComplete="new-password"
                            className="h-11 rounded-lg border-foreground/5 bg-foreground/2 text-foreground placeholder:text-foreground/40 focus:border-primary focus:ring-primary/20 pr-10"
                        />
                        <PasswordVisibilityToggle shown={showPassword} onToggle={() => setShowPassword((prev) => !prev)} />
                    </div>
                    <PasswordRules password={password} />
                </div>

                <div className="space-y-2">
                    <label className="text-sm font-light text-foreground/70" htmlFor="confirmPassword">
                        Confirm password
                    </label>
                    <Input
                        id="confirmPassword"
                        type={showPassword ? "text" : "password"}
                        placeholder="Repeat your password"
                        value={confirmPassword}
                        onChange={setConfirmPassword}
                        required
                        autoComplete="new-password"
                        className="h-11 rounded-lg border-foreground/5 bg-foreground/2 text-foreground placeholder:text-foreground/40 focus:border-primary focus:ring-primary/20"
                    />
                    {mismatch && (
                        <p className="text-[11px] text-red-600 dark:text-red-400">Passwords don&apos;t match yet.</p>
                    )}
                </div>

                <div className="flex justify-center">
                    <HCaptcha
                        sitekey={process.env.NEXT_PUBLIC_HCAPTCHA_SITEKEY!}
                        onVerify={(token) => setCaptchaToken(token)}
                        onExpire={() => setCaptchaToken(null)}
                        ref={captchaRef}
                    />
                </div>

                <Button
                    type="submit"
                    className="h-11 w-full rounded-lg bg-foreground text-background text-sm font-light hover:bg-foreground/90 transition-all duration-200 hover:scale-[1.02] shadow-lg"
                    disabled={isLoading}
                >
                    {isLoading ? <Spinner /> : "Create free account"}
                </Button>

                <p className="text-center text-[11px] text-foreground/40 leading-relaxed">
                    By continuing, you agree to our{" "}
                    <Link
                        href="/terms"
                        className="text-foreground/60 hover:text-foreground transition underline-offset-2 hover:underline"
                    >
                        Terms of Service
                    </Link>{" "}
                    and{" "}
                    <Link
                        href="/privacy"
                        className="text-foreground/60 hover:text-foreground transition underline-offset-2 hover:underline"
                    >
                        Privacy Policy
                    </Link>
                    .
                </p>
            </form>
        </div>
    );
}

function ConfirmEmail({ email, onChangeEmail }: { email: string; onChangeEmail: () => void }) {
    return (
        <div className="flex flex-col items-center justify-center text-center space-y-6">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/15 border border-primary/20">
                <MailIcon className="h-10 w-10 text-primary" />
            </div>
            <div className="space-y-3">
                <h2 className="text-2xl font-light text-foreground">Check your email</h2>
                <p className="text-sm text-foreground/60 max-w-md leading-relaxed">
                    We&apos;ve sent a confirmation link to{" "}
                    <span className="font-medium text-foreground">{email || "your email address"}</span>. Click it
                    and you&apos;ll land in your dashboard, ready to connect your inbox and run your first scan.
                </p>
            </div>
            <div className="w-full rounded-lg border border-foreground/5 bg-foreground/2 p-4 max-w-md text-left space-y-2">
                <p className="text-xs text-foreground/50">
                    Didn&apos;t get it after a minute? Check your spam or promotions folder.
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {email && <ResendConfirmationButton email={email} />}
                    <button
                        type="button"
                        onClick={onChangeEmail}
                        className="text-xs text-foreground/60 hover:text-foreground underline underline-offset-2 transition"
                    >
                        Use a different email
                    </button>
                </div>
            </div>
        </div>
    );
}

function SignupSteps() {
    const steps = ["Create account", "Connect inbox", "See your accounts"];
    return (
        <ol className="flex items-center gap-2 text-[11px] text-foreground/55" aria-label="Sign-up steps">
            {steps.map((step, i) => (
                <li key={step} className="flex items-center gap-2">
                    <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold ${
                            i === 0 ? "bg-primary text-primary-foreground" : "border border-foreground/15 text-foreground/50"
                        }`}
                    >
                        {i + 1}
                    </span>
                    <span className={i === 0 ? "text-foreground/80" : undefined}>{step}</span>
                    {i < steps.length - 1 && <span className="h-px w-3 bg-foreground/15" aria-hidden="true" />}
                </li>
            ))}
        </ol>
    );
}


// Illustrative rows for the preview card on the brand panel (not real data)
const EXAMPLE_FINDINGS = [
    { initial: "F", name: "Fitness tracking app", detail: "Signed up 2016", tag: "In a breach", tone: "red" },
    { initial: "P", name: "Photo printing site", detail: "Last email 2018", tag: "Unused", tone: "amber" },
    { initial: "R", name: "Recipe newsletter", detail: "Signed up 2019", tag: "Deletion sent", tone: "pine" },
] as const;

const TAG_TONES = {
    red: "bg-red-400/15 text-red-200 ring-red-300/20",
    amber: "bg-amber-400/15 text-amber-200 ring-amber-300/20",
    pine: "bg-emerald-400/15 text-emerald-200 ring-emerald-300/20",
} as const;

const TRUST_POINTS = [
    { icon: Shield, title: "Your inbox stays yours", body: "We never move, change, or delete your email, and only send the deletion requests you approve." },
    { icon: Lock, title: "Disconnect anytime", body: "Your tokens are erased and scanning stops." },
    { icon: BadgeCheck, title: "CASA Tier 2 verified", body: "Independently security-assessed." },
] as const;

// Desktop-only left panel. It stays dark in both themes, so its colours are fixed rather than theme tokens.
function BrandPanel() {
    return (
        <aside className="relative hidden lg:flex flex-col overflow-hidden bg-[#0e1613] text-[#e8e8e3]">
            {/* Pine glow and a faint dot grid */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                    background:
                        "radial-gradient(ellipse 90% 60% at 0% 0%, rgba(31,95,74,0.55), transparent 70%), radial-gradient(ellipse 70% 50% at 100% 100%, rgba(127,184,162,0.14), transparent 70%)",
                }}
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-60"
                style={{
                    backgroundImage: "radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px)",
                    backgroundSize: "22px 22px",
                    maskImage: "linear-gradient(to bottom, black, transparent 85%)",
                    WebkitMaskImage: "linear-gradient(to bottom, black, transparent 85%)",
                }}
            />

            <div className="relative flex flex-1 flex-col justify-between gap-12 p-12 xl:p-16 [@media(max-height:820px)]:gap-8 [@media(max-height:820px)]:py-8">
                <Link href="/" className="flex w-fit items-center gap-3">
                    <Logo className="h-9 w-9" />
                    <span className="text-lg font-medium tracking-tight">GhostSweep</span>
                </Link>

                <div className="max-w-lg space-y-10 [@media(max-height:820px)]:space-y-6">
                    <div className="space-y-5">
                        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-emerald-300/80">
                            Your inbox remembers everything
                        </p>
                        <h1 className="text-4xl xl:text-5xl font-medium leading-[1.1] text-white">
                            Sweep your digital footprint clean.
                        </h1>
                        <p className="text-base leading-relaxed text-white/65">
                            Connect your inbox, see every company that has your data, and get the links
                            and contacts to delete them, without hunting through old emails.
                        </p>
                    </div>

                    {/* Product preview */}
                    <div
                        aria-hidden="true"
                        className="rounded-md border border-white/10 bg-white/4 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)] backdrop-blur-sm"
                    >
                        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                            <span className="text-xs font-medium text-white/80">Accounts found in your inbox</span>
                            <span className="font-mono text-[10px] uppercase tracking-wider text-white/35">Example</span>
                        </div>
                        <ul className="divide-y divide-white/6">
                            {EXAMPLE_FINDINGS.map((row) => (
                                <li key={row.name} className="flex items-center gap-3 px-4 py-3">
                                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-white/8 text-xs font-medium text-white/70">
                                        {row.initial}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm text-white/90">{row.name}</p>
                                        <p className="text-[11px] text-white/45">{row.detail}</p>
                                    </div>
                                    <span
                                        className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${TAG_TONES[row.tone]}`}
                                    >
                                        {row.tag}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>

                <ul className="grid max-w-lg grid-cols-3 gap-6 border-t border-white/10 pt-8 [@media(max-height:820px)]:pt-6">
                    {TRUST_POINTS.map(({ icon: Icon, title, body }) => (
                        <li key={title} className="space-y-2">
                            <Icon className="h-4 w-4 text-emerald-300" />
                            <p className="text-sm font-medium text-white/90">{title}</p>
                            <p className="text-xs leading-relaxed text-white/50 [@media(max-height:820px)]:hidden">{body}</p>
                        </li>
                    ))}
                </ul>
            </div>
        </aside>
    );
}

function LoginContent() {
    const searchParams = useSearchParams();
    const referralCode = referralCodeFromRef(searchParams.get("ref"));
    const emailParam = searchParams.get("email");
    const hasReferral = Boolean(referralCode);
    const hasEmailParam = Boolean(emailParam);
    const wantsSignup = searchParams.get("mode") === "signup";
    const [mode, setMode] = useState<Mode>(() =>
        hasReferral || hasEmailParam || wantsSignup ? "signup" : "signin"
    );
    const [email, setEmail] = useState(emailParam ?? "");

    // Typed into the breach check or username search before signing up (never in the link)
    useEffect(() => {
        const typed = takeSignupEmail();
        // eslint-disable-next-line react-hooks/set-state-in-effect -- browser storage, only readable after mount
        if (typed) setEmail(typed);
    }, []);

    const planParam = searchParams.get("plan");
    const authError =
        searchParams.get("error") === "oauth"
            ? "We couldn't finish signing you in with Google. Please try again, or use email and password."
            : null;

    useEffect(() => {
        if (referralCode) {
            localStorage.setItem("referral_code", referralCode);
        }
    }, [referralCode]);

    // Carry a plan picked on the pricing section through sign-up/sign-in to checkout
    useEffect(() => {
        rememberPendingPlan(planParam);
    }, [planParam]);

    return (
        <div className="relative flex min-h-screen w-full overflow-hidden bg-background">
            <div className="relative z-10 grid flex-1 grid-cols-1 lg:grid-cols-2">
                <BrandPanel />

                {/* Right side unchanged except it uses updated forms */}
                <div className="relative col-span-1 flex items-center justify-center px-5 py-10 sm:px-8 lg:px-12">
                    <div className="absolute left-5 top-5 lg:hidden">
                        <Link href="/" className="flex items-center gap-2">
                            <Logo className="h-7 w-7" />
                            <h4 className="text-lg font-light text-foreground">GhostSweep</h4>
                        </Link>
                    </div>
                    <Link
                        href="/"
                        className="absolute right-5 top-6 lg:left-12 lg:right-auto inline-flex items-center gap-1.5 text-xs text-foreground/55 hover:text-foreground transition"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Back to home
                    </Link>

                    <div className="w-full max-w-md">
                        {hasReferral && (
                            <div className="mb-6 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-emerald-800 dark:text-emerald-100 shadow-lg">
                                <div className="flex items-center gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/20">
                                        <Gift className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                                    </div>
                                    <div className="space-y-1">
                                        <p className="text-sm font-semibold">Referral link active!</p>
                                        <p className="text-[12px] text-emerald-800/70 dark:text-emerald-100/70">
                                            Create an account now to lock in your <span className="text-emerald-600 dark:text-emerald-400 font-semibold">50% discount</span> on GhostSweep Pro.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}
                        <div className="mt-16 sm:mt-10 rounded-lg border border-foreground/5 bg-foreground/2 p-6 sm:p-7 shadow-[0_18px_60px_rgba(0,0,0,0.75)] space-y-7">
                            {mode === "confirm" ? (
                                <ConfirmEmail email={email} onChangeEmail={() => setMode("signup")} />
                            ) : (
                                <>
                                    <div className="flex rounded-md border border-foreground/5 bg-foreground/2 p-1">
                                        <button
                                            type="button"
                                            className={`flex-1 rounded-md py-2.5 text-xs sm:text-sm font-light transition-all duration-200 ${mode === "signin"
                                                    ? "bg-foreground text-background shadow"
                                                    : "text-foreground/60 hover:text-foreground"
                                                }`}
                                            onClick={() => setMode("signin")}
                                        >
                                            Sign in
                                        </button>
                                        <button
                                            type="button"
                                            className={`flex-1 rounded-md py-2.5 text-xs sm:text-sm font-light transition-all duration-200 ${mode === "signup"
                                                    ? "bg-foreground text-background shadow"
                                                    : "text-foreground/60 hover:text-foreground"
                                                }`}
                                            onClick={() => setMode("signup")}
                                        >
                                            Create account
                                        </button>
                                    </div>

                                    {authError && (
                                        <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-600 dark:text-red-400">
                                            {authError}
                                        </div>
                                    )}

                                    <div className="space-y-1.5">
                                        <h2 className="text-2xl sm:text-3xl font-light text-foreground tracking-tight">
                                            {mode === "signin" ? "Welcome back" : "Create your free account"}
                                        </h2>
                                        <p className="text-sm text-foreground/60">
                                            {mode === "signin"
                                                ? "Sign in to manage your digital footprint and privacy requests."
                                                : "Free to start, no credit card. You'll connect your inbox next."}
                                        </p>
                                        {mode === "signup" && (
                                            <div className="pt-2">
                                                <SignupSteps />
                                            </div>
                                        )}
                                    </div>

                                    {mode === "signin" ? (
                                        <SignInForm email={email} setEmail={setEmail} />
                                    ) : (
                                        <SignUpForm email={email} setEmail={setEmail} setMode={setMode} />
                                    )}
                                </>
                            )}
                        </div>

                        {/* The full trust panel is desktop-only, so phones get the short version here */}
                        <ul className="mt-5 flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs text-foreground/60 lg:hidden">
                            <li className="flex items-center gap-1.5">
                                <Shield className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                Never moves or deletes email
                            </li>
                            <li className="flex items-center gap-1.5">
                                <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                Disconnect anytime
                            </li>
                            <li className="flex items-center gap-1.5">
                                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                CASA Tier 2 verified
                            </li>
                        </ul>

                        <p className="mt-4 text-[11px] text-center text-foreground/35">
                            Protected with OAuth. GhostSweep never sees your email password.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function LoginPage() {
    return (
        <Suspense fallback={
            <div className="flex min-h-screen items-center justify-center bg-background">
                <Spinner />
            </div>
        }>
            <LoginContent />
        </Suspense>
    );
}
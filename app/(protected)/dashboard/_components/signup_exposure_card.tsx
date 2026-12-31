"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/utils/format_date";
import ConnectInboxButtons from "./connect_inbox_buttons";
import { SIGNUP_CHECK_QUERY_KEY, useSignupCheck } from "./use_signup_check";

const SHOWN = 4;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

// A new user's first result, before they connect anything: which breaches the address they signed up
// with is in, and what to do first. Also starts the check when it's due (once per visit).
export default function SignupExposureCard() {
    const queryClient = useQueryClient();
    const { data } = useSignupCheck();

    const check = useMutation({
        mutationFn: async (force: boolean) => {
            const res = await fetch("/api/signup-breach-check", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ force }),
            });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(body.error || "Couldn't check for breaches. Please try again.");
        },
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: SIGNUP_CHECK_QUERY_KEY });
            queryClient.invalidateQueries({ queryKey: ["user_breaches"] });
        },
    });

    const started = useRef(false);
    const { mutate } = check;
    useEffect(() => {
        if (!data?.due || started.current) return;
        started.current = true;
        mutate(false);
    }, [data?.due, mutate]);

    if (!data?.show || !data.exposure) return null;

    const { email, status, exposure, profiles } = data;
    const checking = check.isPending || (data.due && !check.isError);
    const found = exposure.total > 0;
    const failed = !checking && (check.isError || status === "failed");
    const more = exposure.breaches.length - SHOWN;

    const title = found
        ? `Your email was in ${plural(exposure.total, "known data breach", "known data breaches")}`
        : checking
          ? "Checking your email for data breaches"
          : failed
            ? "We couldn't check your email for breaches"
            : status === "ok"
              ? "Your email isn't in any known data breach"
              : "Check your email for data breaches";

    return (
        <section
            className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            aria-labelledby="signup-exposure-title"
            aria-busy={checking}
        >
            <div className="space-y-2 p-6 sm:p-8">
                <p className="flex min-w-0 items-center gap-2 text-sm text-foreground/60">
                    {checking ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                    ) : found ? (
                        <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden />
                    ) : status === "ok" ? (
                        <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                    ) : null}
                    <span className="truncate">{email}</span>
                </p>
                <h2 id="signup-exposure-title" className="text-2xl font-semibold tracking-tight text-foreground" aria-live="polite">
                    {title}
                </h2>
                <p className="max-w-2xl text-foreground/60">
                    {found
                        ? exposure.withPassword > 0
                            ? `${exposure.withPassword === exposure.total ? (exposure.total === 1 ? "It" : "All of them") : `${exposure.withPassword.toLocaleString()} of them`} exposed passwords.${
                                  exposure.passwordSites.length > 0
                                      ? ` Start by changing yours for ${list(exposure.passwordSites.slice(0, 3))}, and anywhere else you used the same one.`
                                      : " If you reuse a password, change it on your most important accounts first."
                              }`
                            : "None of them exposed passwords. Watch for scam emails that use the details below."
                        : checking
                          ? "This takes a few seconds."
                          : failed
                            ? "This doesn't mean you're in the clear. Please try again."
                            : status === "ok"
                              ? "That covers breaches made public so far. We'll check again from time to time when you visit."
                              : "We'll look up your address in Have I Been Pwned's list of known breaches."}
                </p>
                {check.isError && <p className="text-sm text-foreground/60">{check.error.message}</p>}
                {!checking && status !== "ok" && (
                    <Button variant="outline" className="mt-2 bg-card" onClick={() => mutate(true)}>
                        {status === "cleared" || !status ? "Check my email" : "Try again"}
                    </Button>
                )}
                {found && failed && <p className="text-sm text-amber-700 dark:text-amber-400">We couldn&apos;t check for newer breaches just now. These are from the last check.</p>}
            </div>

            {exposure.breaches.length > 0 && (
                <ul className="divide-y divide-border border-t border-border">
                    {exposure.breaches.slice(0, SHOWN).map((b) => (
                        <li key={`${b.name}-${b.date}`} className="flex flex-col gap-0.5 px-6 py-3.5 sm:flex-row sm:items-baseline sm:gap-6 sm:px-8">
                            <span className="min-w-0 break-words font-medium text-foreground sm:w-56 sm:shrink-0">{b.name}</span>
                            <span className="min-w-0 flex-1 text-sm text-foreground/60">
                                {b.exposed.length > 0 ? b.exposed.slice(0, 4).join(", ") : "Exposed data not listed"}
                                {b.exposed.length > 4 && ` and ${b.exposed.length - 4} more`}
                            </span>
                            {b.date && <span className="shrink-0 text-sm tabular-nums text-foreground/60">{formatDate(b.date)}</span>}
                        </li>
                    ))}
                </ul>
            )}

            {(more > 0 || exposure.sensitive > 0) && (
                <CardLink href="/dashboard/breaches">
                    {exposure.sensitive > 0
                        ? `See all ${exposure.total}, including ${plural(exposure.sensitive, "sensitive breach", "sensitive breaches")} we haven't named here`
                        : `See all ${exposure.total} breaches`}
                </CardLink>
            )}

            {/* The one next step, straight after the result */}
            <div className="space-y-5 border-t border-border bg-primary/[0.05] p-6 sm:p-8">
                <div className="space-y-2">
                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-primary">Step 2 of 3</p>
                    <h3 className="text-xl font-semibold tracking-tight text-foreground">Now find the accounts you&apos;ve forgotten</h3>
                    <p className="max-w-2xl text-foreground/60">
                        {found ? "Breach lists only show companies that were hacked. " : ""}
                        Your inbox shows who else has your details. We never change your email or keep full messages, and you can
                        disconnect anytime.
                    </p>
                </div>
                <ConnectInboxButtons email={email} placement="breach_result" />
            </div>

            {profiles && (
                <CardLink href="/dashboard/identity-shadow">
                    {profiles.count > 0
                        ? `${plural(profiles.count, "public profile uses", "public profiles use")} a username like yours. See which are yours`
                        : profiles.scanning
                          ? "Searching public sites for profiles with your username"
                          : "Search public sites for a username you use. No inbox needed"}
                </CardLink>
            )}

            <p className="border-t border-border px-6 py-3 text-xs text-foreground/60 sm:px-8">
                Breach data from{" "}
                <a href="https://haveibeenpwned.com" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                    Have I Been Pwned
                </a>
                .
            </p>
        </section>
    );
}

function CardLink({ href, children }: { href: string; children: React.ReactNode }) {
    return (
        <Link
            href={href}
            className="group flex items-center justify-between gap-4 border-t border-border px-6 py-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/30 sm:px-8"
        >
            <span className="min-w-0">{children}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-foreground/60 transition-transform group-hover:translate-x-0.5" />
        </Link>
    );
}

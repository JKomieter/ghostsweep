"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ChevronRight, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/utils/format_date";
import type { ExposureSummary, SignupCheckStatus } from "@/lib/signup-breach-check";

type SignupCheck = {
    show: boolean;
    due: boolean;
    email?: string | null;
    status?: SignupCheckStatus | null;
    exposure?: ExposureSummary;
    profiles?: { count: number; scanning: boolean } | null;
};

const QUERY_KEY = ["signup-breach-check"];
const SHOWN = 4;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

// A new user's first result, before they connect anything: which breaches the address they signed up
// with is in, and what to do first. Also starts the check when it's due (once per visit).
export default function SignupExposureCard() {
    const queryClient = useQueryClient();
    const { data } = useQuery<SignupCheck>({
        queryKey: QUERY_KEY,
        queryFn: async () => {
            const res = await fetch("/api/signup-breach-check");
            if (!res.ok) throw new Error("Couldn't load your breach check");
            return res.json();
        },
        refetchOnWindowFocus: false,
        // The username search that starts at sign-up takes a minute or so
        refetchInterval: (q) => (q.state.data?.show && q.state.data.profiles?.scanning ? 10_000 : false),
    });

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
            queryClient.invalidateQueries({ queryKey: QUERY_KEY });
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
                            {b.date && <span className="shrink-0 text-sm tabular-nums text-foreground/50">{formatDate(b.date)}</span>}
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

            {profiles && (
                <CardLink href="/dashboard/identity-shadow">
                    {profiles.count > 0
                        ? `${plural(profiles.count, "public profile uses", "public profiles use")} a username like yours. See which are yours`
                        : profiles.scanning
                          ? "Searching public sites for profiles with your username"
                          : "Search public sites for a username you use. No inbox needed"}
                </CardLink>
            )}

            <div className="flex flex-col gap-4 border-t border-border bg-muted/30 px-6 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
                <p className="max-w-xl text-sm text-foreground/65">
                    {check.isError
                        ? check.error.message
                        : `Next, connect your inbox to find the accounts you've forgotten${found ? ", including any at these companies" : ""}. Nothing is sent or deleted unless you approve it.`}
                </p>
                <div className="flex shrink-0 flex-wrap gap-2">
                    {!checking && status !== "ok" && (
                        <Button variant="outline" className="bg-card" onClick={() => mutate(true)}>
                            {status === "cleared" || !status ? "Check my email" : "Try again"}
                        </Button>
                    )}
                    <Button asChild className="group gap-2">
                        <Link href="/dashboard/settings">
                            Connect inbox
                            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                        </Link>
                    </Button>
                </div>
            </div>
            <p className="border-t border-border px-6 py-3 text-xs text-foreground/50 sm:px-8">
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
            <ChevronRight className="h-4 w-4 shrink-0 text-foreground/40 transition-transform group-hover:translate-x-0.5" />
        </Link>
    );
}

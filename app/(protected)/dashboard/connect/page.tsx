import Image from "next/image";
import { redirect } from "next/navigation";
import { AlertTriangle, Check, ShieldCheck } from "lucide-react";
import { PageHeader, PageShell, Panel } from "@/components/app/surface";
import { GmailLogo, OutLookLogo } from "@/svgs";
import type { InboxProvider } from "@/lib/connect-inbox";
import { isFirstInboxConnection } from "@/utils/first-inbox";
import { createClient } from "@/utils/supabase/server";
import ConnectActions from "./connect-actions";
import NoGmailInbox from "./no-gmail-inbox";

type PageProps = { searchParams: Promise<{ provider?: string | string[]; problem?: string | string[]; choose?: string | string[] }> };

// `permission` is the provider's own wording, so people can match it to what's on the screen.
const PROVIDERS = {
    gmail: {
        name: "Gmail",
        company: "Google",
        startUrl: "/api/google/oauth/start",
        Logo: GmailLogo,
        permission: "View your email messages and settings",
        hasBox: true,
        steps: [
            "Choose the Gmail account you want to scan.",
            <>
                If you see a box next to <strong className="font-semibold text-foreground">View your email messages and settings</strong>,
                tick it. Google may leave it empty.
            </>,
            "Press Continue. You'll come straight back to GhostSweep.",
        ],
        note: null,
    },
    outlook: {
        name: "Outlook",
        company: "Microsoft",
        startUrl: "/api/microsoft/oauth",
        Logo: OutLookLogo,
        permission: "Read your mail",
        hasBox: false,
        steps: [
            "Choose the Outlook account you want to scan.",
            <>
                Look for <strong className="font-semibold text-foreground">Read your mail</strong> in the list of permissions.
            </>,
            "Accept the request. You'll come straight back to GhostSweep.",
        ],
        note: "Work or school account? If Microsoft says you need approval, your IT admin has to allow GhostSweep first.",
    },
} as const;

/** The step before Google's or Microsoft's permission screen, and where people land if they missed it. */
export default async function ConnectInboxPage({ searchParams }: PageProps) {
    const { provider, problem, choose } = await searchParams;
    if (provider !== "gmail" && provider !== "outlook") redirect("/dashboard");

    const { name, company, startUrl, Logo, permission, hasBox, steps, note } = PROVIDERS[provider satisfies InboxProvider];
    const failed = problem === "missing" || problem === "denied";

    // Only for counting: reconnecting an inbox isn't a new user deciding whether to connect
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const firstInbox = user ? await isFirstInboxConnection(supabase, user.id) : false;

    if (provider === "gmail" && problem === "no_inbox") return <NoGmailInbox firstInbox={firstInbox} />;

    return (
        <PageShell narrow>
            {failed && (
                <div role="alert">
                    <Panel tone="danger">
                        <div className="flex items-start gap-3">
                            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                            <div className="space-y-1">
                                <p className="font-medium text-foreground">
                                    {problem === "missing" ? `We can't read your ${name} yet` : `${name} wasn't connected`}
                                </p>
                                <p className="text-sm text-foreground/60">
                                    {problem === "missing"
                                        ? `You signed in, but GhostSweep wasn't given permission to read your email, so a scan can't run. Try again and allow it this time.`
                                        : `${company}'s permission screen was closed or declined. If that wasn't on purpose, try again and allow access.`}
                                </p>
                            </div>
                        </div>
                    </Panel>
                </div>
            )}

            <PageHeader
                eyebrow={`Connect ${name}`}
                title="Allow GhostSweep to read your email"
                description={`${company} asks for your permission on the next screen. Without it, we can't scan your inbox.`}
            />

            <Panel>
                <div className="space-y-6">
                    {/* A picture of the provider's permission row, not a control */}
                    <figure className="space-y-2">
                        <div
                            aria-hidden="true"
                            className="flex select-none items-center gap-4 rounded-lg border-2 border-primary bg-primary/[0.05] p-4"
                        >
                            <Logo className="h-6 w-6 shrink-0" />
                            <span className="min-w-0 flex-1 font-medium text-foreground">{permission}</span>
                            {hasBox && (
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-primary text-primary-foreground">
                                    <Check className="h-4 w-4" strokeWidth={3} />
                                </span>
                            )}
                        </div>
                        <figcaption className="text-xs text-foreground/60">
                            Example only. Look for this permission on {company}&apos;s screen.
                        </figcaption>
                    </figure>

                    <ol className="space-y-3">
                        {steps.map((step, i) => (
                            <li key={i} className="flex items-start gap-3 text-sm leading-relaxed text-foreground/70">
                                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                                    {i + 1}
                                </span>
                                <span>{step}</span>
                            </li>
                        ))}
                    </ol>

                    {note && <p className="text-sm text-foreground/60">{note}</p>}

                    <ConnectActions
                        provider={provider}
                        problem={failed ? problem : null}
                        firstInbox={firstInbox}
                        // Their last account had no inbox: ask Google to show the account list
                        startUrl={provider === "gmail" && choose === "1" ? `${startUrl}?choose=1` : startUrl}
                    >
                        <Logo className="h-4 w-4" />
                        {failed ? `Try again with ${company}` : `Continue to ${company}`}
                    </ConnectActions>
                </div>
            </Panel>

            <p className="flex items-start gap-2 text-sm text-foreground/60">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                    We look for sign-up, receipt and security emails and keep only what we find, never full messages. This
                    permission can&apos;t change or delete your email.{" "}
                    {/* A new tab, so nobody loses their place here */}
                    <a
                        href="/inbox-access"
                        target="_blank"
                        rel="noopener"
                        className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        See exactly what we read and keep<span className="sr-only"> (opens in a new tab)</span>
                    </a>
                </span>
            </p>

            {/* The same story as the homepage's founder section */}
            <figure className="flex items-start gap-4 border-t border-border pt-6">
                <Image
                    src="/founder.jpg"
                    alt="Joel Komieter, founder of GhostSweep"
                    width={96}
                    height={96}
                    className="h-12 w-12 shrink-0 rounded-full border border-border object-cover"
                />
                <div className="space-y-1 text-sm leading-relaxed">
                    <blockquote className="text-foreground/75">
                        I built GhostSweep after a shopping account I&apos;d forgotten led to someone trying to use my credit
                        card. Your inbox is yours: you can disconnect it anytime in Settings.
                    </blockquote>
                    <figcaption className="text-foreground/60">Joel Komieter, founder</figcaption>
                </div>
            </figure>
        </PageShell>
    );
}

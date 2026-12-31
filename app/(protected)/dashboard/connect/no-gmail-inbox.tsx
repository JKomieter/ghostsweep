"use client";

// Shown when someone picks a Google account that uses another address (Yahoo, iCloud...). There's no Gmail
// inbox behind it, so every scan would fail however often they reconnect.
import { useEffect, useState } from "react";
import { PageHeader, PageShell, Panel } from "@/components/app/surface";
import { Button } from "@/components/ui/button";
import { trackFunnel } from "@/lib/analytics";
import { connectInboxUrl } from "@/lib/connect-inbox";
import { GmailLogo, OutLookLogo } from "@/svgs";

const WANTED = [
    { id: "yahoo", label: "Yahoo" },
    { id: "icloud", label: "iCloud" },
    { id: "other", label: "Another one" },
] as const;

export default function NoGmailInbox({ firstInbox }: { firstInbox: boolean }) {
    const [counted, setCounted] = useState(false);
    useEffect(() => {
        trackFunnel({ name: "connect_page_opened", props: { provider: "gmail", after: "no_inbox", first_inbox: firstInbox } });
    }, [firstInbox]);

    return (
        <PageShell narrow>
            <PageHeader
                eyebrow="Connect Gmail"
                title="This Google account has no Gmail inbox"
                description="You signed in fine, but there are no emails here for us to scan."
            />

            <Panel>
                <div className="space-y-6">
                    <div className="space-y-3 text-sm leading-relaxed text-foreground/70">
                        <p>
                            This usually means the Google account uses an address from somewhere else, like Yahoo or iCloud. Those
                            emails are kept by that company, not by Google, and GhostSweep can only scan Gmail and Outlook inboxes.
                        </p>
                        <p>Connecting the same account again won&apos;t help. If you have a Gmail or Outlook inbox, choose that one instead.</p>
                        <p>Work or school account? Your IT admin may have Gmail turned off.</p>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                        <Button asChild className="gap-2">
                            <a href={`${connectInboxUrl("gmail")}&choose=1`}>
                                <GmailLogo className="h-4 w-4" />
                                Choose another Google account
                            </a>
                        </Button>
                        <Button asChild variant="outline" className="gap-2 bg-card">
                            <a href={connectInboxUrl("outlook")}>
                                <OutLookLogo className="h-4 w-4" />
                                Connect Outlook
                            </a>
                        </Button>
                        <Button asChild variant="ghost" className="text-foreground/60">
                            <a href="/dashboard" onClick={() => trackFunnel({ name: "connect_skipped", props: { provider: "gmail", first_inbox: firstInbox } })}>
                                Not now
                            </a>
                        </Button>
                    </div>
                </div>
            </Panel>

            <Panel>
                <div role="status" className="space-y-1">
                    <p className="font-medium text-foreground">{counted ? "Thanks, we've counted your vote" : "Which inbox should we support next?"}</p>
                    <p className="text-sm text-foreground/60">
                        {counted
                            ? "It helps us decide what to build. We didn't save your name or email with it."
                            : "One tap, and it's anonymous. We can't promise it, but it helps us decide."}
                    </p>
                </div>
                {!counted && (
                    <div className="mt-4 flex flex-wrap gap-2">
                        {WANTED.map(({ id, label }) => (
                            <Button
                                key={id}
                                variant="outline"
                                size="sm"
                                className="bg-card"
                                onClick={() => {
                                    trackFunnel({ name: "inbox_support_wanted", props: { inbox: id } });
                                    setCounted(true);
                                }}
                            >
                                {label}
                            </Button>
                        ))}
                    </div>
                )}
            </Panel>
        </PageShell>
    );
}

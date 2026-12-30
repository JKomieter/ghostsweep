"use client";

import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { trackFunnel } from "@/lib/analytics";
import type { ConnectProblem, InboxProvider } from "@/lib/connect-inbox";

/** The connect page's two buttons. Also counts where people stop: opened, continued, not now, or sent back. */
export default function ConnectActions({
    provider,
    problem,
    firstInbox,
    startUrl,
    children,
}: {
    provider: InboxProvider;
    problem: ConnectProblem | null;
    firstInbox: boolean;
    startUrl: string;
    children: ReactNode;
}) {
    useEffect(() => {
        trackFunnel({ name: "connect_page_opened", props: { provider, after: problem ?? "none", first_inbox: firstInbox } });
    }, [provider, problem, firstInbox]);

    return (
        <div className="flex flex-col gap-2 sm:flex-row">
            <Button asChild className="gap-2">
                <a href={startUrl} onClick={() => trackFunnel({ name: "connect_continued", props: { provider, first_inbox: firstInbox } })}>
                    {children}
                </a>
            </Button>
            <Button asChild variant="ghost" className="text-foreground/60">
                {/* A full load, so a Connect button left in its "Connecting…" state resets */}
                <a href="/dashboard" onClick={() => trackFunnel({ name: "connect_skipped", props: { provider, first_inbox: firstInbox } })}>
                    Not now
                </a>
            </Button>
        </div>
    );
}

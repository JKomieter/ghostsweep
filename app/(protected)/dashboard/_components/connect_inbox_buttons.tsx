"use client";

import { Button } from "@/components/ui/button";
import { trackFunnel } from "@/lib/analytics";
import { connectInboxUrl, likelyProvider, type InboxProvider } from "@/lib/connect-inbox";
import { GmailLogo, OutLookLogo } from "@/svgs";

const PROVIDERS = {
    gmail: { label: "Connect Gmail", Logo: GmailLogo },
    outlook: { label: "Connect Outlook", Logo: OutLookLogo },
} as const;

/** Connect Gmail / Connect Outlook, with the one that matches their sign-up address first. */
export default function ConnectInboxButtons({ email, placement }: { email?: string | null; placement: string }) {
    const first = likelyProvider(email);
    const order: InboxProvider[] = first === "outlook" ? ["outlook", "gmail"] : ["gmail", "outlook"];
    return (
        <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
            {order.map((provider, i) => {
                const { label, Logo } = PROVIDERS[provider];
                return (
                    <Button key={provider} asChild variant={i === 0 ? "default" : "outline"} className={i === 0 ? "gap-2" : "gap-2 bg-card"}>
                        <a
                            href={connectInboxUrl(provider)}
                            onClick={() => trackFunnel({ name: "connect_prompt_clicked", props: { provider, placement } })}
                        >
                            <Logo className="h-4 w-4" />
                            {label}
                        </a>
                    </Button>
                );
            })}
        </div>
    );
}

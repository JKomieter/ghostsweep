"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { clearTeaserHandoff, readTeaserHandoff, type TeaserHandoff } from "@/lib/teaser-handoff";

// Picks up the homepage teaser scan the visitor ran before signing up, so their first dashboard
// visit continues that result instead of starting from nothing. One click adds the username to
// their Identity Shadow scan, where those profiles can be tracked and removed.
export default function TeaserHandoffBanner() {
    const router = useRouter();
    const [handoff, setHandoff] = useState<TeaserHandoff | null>(null);
    const [saving, setSaving] = useState(false);

    // Browser storage is only readable after mount
    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setHandoff(readTeaserHandoff());
    }, []);

    if (!handoff) return null;

    const dismiss = () => {
        clearTeaserHandoff();
        setHandoff(null);
    };

    const addToShadowScan = async () => {
        setSaving(true);
        try {
            const res = await fetch("/api/user-selectors", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ selector_value: handoff.username }),
            });
            // 409 means it's already being tracked, which is just as good
            if (!res.ok && res.status !== 409) throw new Error("Failed to add username");
            clearTeaserHandoff();
            router.push("/dashboard/identity-shadow");
        } catch {
            toast.error("Couldn't add that username", {
                description: "You can add it yourself on the Identity Shadow page.",
            });
            setSaving(false);
        }
    };

    const n = handoff.profilesFound;

    return (
        <section className="relative overflow-hidden rounded-xl border border-border bg-card p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-8">
            <button
                onClick={dismiss}
                className="absolute right-3 top-3 rounded-md p-2 text-foreground/45 transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
                aria-label="Dismiss"
            >
                <X className="h-4 w-4" />
            </button>

            <div className="max-w-2xl space-y-3 pr-8">
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">From your homepage scan</p>
                <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                    We found <span className="tabular-nums">{n}</span> public profile{n === 1 ? "" : "s"} for{" "}
                    <span className="break-all">@{handoff.username}</span>
                </h2>
                <p className="text-foreground/60">
                    {handoff.sites.length > 0 && (
                        <>Including {handoff.sites.join(", ")}. </>
                    )}
                    Add this username to your shadow scan to see every profile, check which ones were in
                    breaches, and get the steps to remove them.
                </p>
            </div>

            <Button onClick={addToShadowScan} disabled={saving} className="group mt-6 gap-2">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Track these profiles
                {!saving && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />}
            </Button>
        </section>
    );
}

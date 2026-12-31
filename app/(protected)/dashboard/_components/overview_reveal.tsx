"use client";

// The Overview's cards each load on their own, and used to appear one by one, pushing the page down each time.
// They all mount and load straight away, but show together once the ones at the top know what they'll say.
import { useEffect, useState, type ReactNode } from "react";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { useProgress } from "./next_step_plan";
import { useSignupCheck } from "./use_signup_check";
import { useWhatsNew } from "./whats_new";

/** One slow answer mustn't hold back the rest of the page. */
const LONGEST_WAIT_MS = 2_500;

export default function OverviewReveal({ children }: { children: ReactNode }) {
    const loading = [useSignupCheck().isPending, useProgress().isPending, useWhatsNew().isPending].some(Boolean);
    const [waited, setWaited] = useState(false);
    // Once shown it stays shown, even if something loads again
    const [shown, setShown] = useState(false);
    if (!shown && (!loading || waited)) setShown(true);

    useEffect(() => {
        const t = setTimeout(() => setWaited(true), LONGEST_WAIT_MS);
        return () => clearTimeout(t);
    }, []);

    return (
        <>
            {!shown && (
                <SkeletonGroup label="Loading your overview" className="space-y-8">
                    <Skeleton className="h-40 w-full rounded-xl" />
                    <Skeleton className="h-80 w-full rounded-xl" />
                    <Skeleton className="h-32 w-full rounded-xl" />
                </SkeletonGroup>
            )}
            <div className={shown ? "animate-page-in space-y-8" : "hidden"}>{children}</div>
        </>
    );
}

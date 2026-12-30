import { useQuery } from "@tanstack/react-query";
import type { ExposureSummary, SignupCheckStatus } from "@/lib/signup-breach-check";

export type SignupCheck = {
    show: boolean;
    due: boolean;
    /** Whether any inbox is connected */
    connected: boolean;
    email?: string | null;
    status?: SignupCheckStatus | null;
    exposure?: ExposureSummary;
    profiles?: { count: number; scanning: boolean } | null;
};

export const SIGNUP_CHECK_QUERY_KEY = ["signup-breach-check"];

/** What a new user sees before connecting an inbox. Shared, so the dashboard shows one connect step, not several. */
export function useSignupCheck() {
    return useQuery<SignupCheck>({
        queryKey: SIGNUP_CHECK_QUERY_KEY,
        queryFn: async () => {
            const res = await fetch("/api/signup-breach-check");
            if (!res.ok) throw new Error("Couldn't load your breach check");
            return res.json();
        },
        refetchOnWindowFocus: false,
        // The username search that starts at sign-up takes a minute or so
        refetchInterval: (q) => (q.state.data?.show && q.state.data.profiles?.scanning ? 10_000 : false),
    });
}

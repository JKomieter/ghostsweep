import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { OUTCOME_LABEL, type Outcome } from "@/lib/deletion-outcome";

const UNDO_TOAST_MS = 10_000;

async function post(deletion_request_id: string, outcome: Outcome | "undo") {
    const res = await fetch("/api/deletion_requests/outcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deletion_request_id, outcome }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Couldn't update the request");
    return data;
}

/**
 * The user's verdict on a v2 deletion request ("Deleted", "They need me to verify", "Refused"),
 * with an Undo toast. GhostSweep never sets these itself.
 */
export function useRequestOutcome(options: { extraInvalidate?: unknown[][] } = {}) {
    const queryClient = useQueryClient();
    const invalidate = () => {
        queryClient.invalidateQueries({ queryKey: ["deletion_requests"] });
        queryClient.invalidateQueries({ queryKey: ["accounts"] });
        queryClient.invalidateQueries({ queryKey: ["account_details"] });
        for (const key of options.extraInvalidate ?? []) queryClient.invalidateQueries({ queryKey: key });
    };

    const undo = useMutation({
        mutationFn: (id: string) => post(id, "undo"),
        onSuccess: () => {
            toast.success("Undone");
            invalidate();
        },
        onError: (e: Error) => toast.error(e.message),
    });

    const setOutcome = useMutation({
        mutationFn: ({ id, outcome }: { id: string; outcome: Outcome; serviceName: string }) => post(id, outcome),
        onSuccess: (_data, { id, outcome, serviceName }) => {
            toast.success(outcome === "deleted" ? `${serviceName} marked as deleted` : `${serviceName}: ${OUTCOME_LABEL[outcome]}`, {
                duration: UNDO_TOAST_MS,
                action: { label: "Undo", onClick: () => undo.mutate(id) },
            });
            invalidate();
        },
        onError: (e: Error) => toast.error(e.message),
    });

    return { setOutcome, undo };
}

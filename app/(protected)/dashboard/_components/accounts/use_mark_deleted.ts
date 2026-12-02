import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ACCOUNTS_DELETED_EVENT } from "../scan_feedback_prompt";

const UNDO_TOAST_MS = 10_000;

async function setAccountStatus(ids: string[], status: "deleted" | "active") {
    const res = await fetch("/api/dashboard/accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, status }),
    });
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || (status === "deleted" ? "Failed to mark accounts as deleted" : "Failed to restore accounts"));
    }
    return res.json() as Promise<{ updated: number }>;
}

function plural(n: number) {
    return `${n} account${n === 1 ? "" : "s"}`;
}

/**
 * "I've deleted this" (the user closes the account on the site; GhostSweep only records it)
 * and restoring it again. Marking shows a toast with an Undo button.
 */
export function useMarkDeleted(
    options: { onMarked?: () => void; onRestored?: () => void; extraInvalidate?: unknown[][] } = {},
) {
    const queryClient = useQueryClient();

    const invalidate = () => {
        queryClient.invalidateQueries({ queryKey: ["accounts"] });
        queryClient.invalidateQueries({ queryKey: ["deletion_requests"] });
        for (const key of options.extraInvalidate ?? []) queryClient.invalidateQueries({ queryKey: key });
    };

    const restore = useMutation({
        mutationFn: (ids: string[]) => setAccountStatus(ids, "active"),
        onSuccess: (data) => {
            toast.success(`Restored ${plural(data.updated)}`);
            invalidate();
            options.onRestored?.();
        },
        onError: (error: Error) => toast.error(error.message),
    });

    const markDeleted = useMutation({
        mutationFn: (ids: string[]) => setAccountStatus(ids, "deleted"),
        onSuccess: (data, ids) => {
            toast.success(`Marked ${plural(data.updated)} as deleted`, {
                duration: UNDO_TOAST_MS,
                action: { label: "Undo", onClick: () => restore.mutate(ids) },
            });
            invalidate();
            options.onMarked?.();
            // A good moment to ask for a rating; the prompt decides whether to
            window.dispatchEvent(new Event(ACCOUNTS_DELETED_EVENT));
        },
        onError: (error: Error) => toast.error(error.message),
    });

    return { markDeleted, restore };
}

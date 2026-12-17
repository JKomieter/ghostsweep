"use client";

// Downloads the deletion report PDF (Pro). Other plans get the upgrade instead.
import * as React from "react";
import { FileDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { usePaywall } from "../upgrade_paywall";

export default function DeletionReportButton() {
    const { openPaywall } = usePaywall();
    const [busy, setBusy] = React.useState(false);

    const download = async () => {
        setBusy(true);
        try {
            const res = await fetch("/api/deletion_requests/report");
            if (res.status === 402) {
                openPaywall("deletions");
                return;
            }
            if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't build your report");
            const blob = await res.blob();
            const name = res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "ghostsweep-deletion-report.pdf";
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = name;
            a.click();
            URL.revokeObjectURL(url);
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Button variant="outline" size="sm" onClick={download} disabled={busy} className="gap-2">
            {busy ? <Spinner className="h-4 w-4" /> : <FileDown className="h-4 w-4" />}
            Deletion report (PDF)
        </Button>
    );
}

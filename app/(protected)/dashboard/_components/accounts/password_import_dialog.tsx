"use client";

// Add accounts from a password manager export: the accounts a sweep can't find because they never
// emailed the user. The file is read here, in the browser (lib/password-import.ts); only each website
// and its email username are sent to POST /api/password_import. Passwords and notes never leave the device.
import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, ShieldCheck, Upload } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import ServiceLogo from "@/components/service-logo";
import { cn } from "@/lib/utils";
import { ImportError, parseVaultExport, type ImportResult } from "@/lib/password-import";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const PREVIEW_ROWS = 60;

const MANAGERS = [
    {
        id: "bitwarden",
        name: "Bitwarden / Vaultwarden",
        steps: "In the web vault, open Tools → Export vault. Choose .json or .csv (not the encrypted format) and export.",
    },
    { id: "1password", name: "1Password", steps: "In the desktop app, choose File → Export, pick your account, and choose CSV." },
    { id: "lastpass", name: "LastPass", steps: "Open Account options → Advanced → Export, and save the LastPass CSV file." },
    {
        id: "chrome",
        name: "Chrome / Edge",
        steps: "Chrome: Google Password Manager → Settings → Export passwords. Edge: Settings → Passwords → ⋯ → Export passwords.",
    },
    { id: "firefox", name: "Firefox", steps: "Go to about:logins, open the ⋯ menu, and choose Export Passwords." },
    { id: "safari", name: "Safari / Passwords", steps: "In Safari or the Passwords app, choose File → Export (All) Passwords to File." },
] as const;

type Parsed = ImportResult & { fileName: string };

export default function PasswordImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const queryClient = useQueryClient();
    const [manager, setManager] = React.useState<(typeof MANAGERS)[number]["id"]>("bitwarden");
    const [parsed, setParsed] = React.useState<Parsed | null>(null);
    const [error, setError] = React.useState<string | null>(null);
    const [reading, setReading] = React.useState(false);
    const fileInput = React.useRef<HTMLInputElement>(null);

    const reset = () => {
        setParsed(null);
        setError(null);
        if (fileInput.current) fileInput.current.value = "";
    };

    const onFile = async (file: File | undefined) => {
        reset();
        if (!file) return;
        if (file.size > MAX_FILE_BYTES) {
            setError("That file is too big to be a password export.");
            return;
        }
        setReading(true);
        try {
            const text = await file.text();
            const result = parseVaultExport(text);
            if (result.entries.length === 0) setError("We didn't find any websites in that file. App-only and local logins can't be added.");
            else setParsed({ ...result, fileName: file.name });
        } catch (e) {
            setError(e instanceof ImportError ? e.message : "We couldn't read that file. Export your passwords as CSV and try again.");
        } finally {
            setReading(false);
            // The text with passwords goes out of scope here; nothing else keeps it
            if (fileInput.current) fileInput.current.value = "";
        }
    };

    const add = useMutation({
        mutationFn: async (entries: ImportResult["entries"]) => {
            const res = await fetch("/api/password_import", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ entries }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Couldn't import your accounts");
            return data as { added: number; already_found: number; not_added: number };
        },
        onSuccess: (r) => {
            const parts = [
                r.already_found ? `${r.already_found} ${r.already_found === 1 ? "was" : "were"} already on your list` : null,
                r.not_added ? `${r.not_added} couldn't be added` : null,
            ].filter(Boolean);
            toast.success(r.added ? `Added ${r.added} ${r.added === 1 ? "account" : "accounts"}` : "No new accounts to add", {
                description: [parts.join(", "), "Delete the export file now: it has your passwords in plain text."].filter(Boolean).join(". "),
                duration: 10000,
            });
            queryClient.invalidateQueries({ queryKey: ["accounts"] });
            reset();
            onOpenChange(false);
        },
        onError: (e: Error) => toast.error(e.message),
    });

    const withEmail = parsed?.entries.filter((e) => e.email).length ?? 0;
    const steps = MANAGERS.find((m) => m.id === manager)!.steps;

    return (
        <Dialog
            open={open}
            onOpenChange={(o) => {
                if (add.isPending) return;
                if (!o) reset();
                onOpenChange(o);
            }}
        >
            <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto bg-background border border-foreground/10">
                <DialogHeader className="space-y-1">
                    <DialogTitle className="flex items-center gap-2">
                        <KeyRound className="h-5 w-5" /> Import from your password manager
                    </DialogTitle>
                    <DialogDescription>
                        Accounts that never emailed you don&apos;t show up in a scan. Your password manager knows about them.
                    </DialogDescription>
                </DialogHeader>

                <p className="flex items-start gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs text-foreground/75">
                    <ShieldCheck className="mt-px h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
                    <span>
                        The file is read on this device and never uploaded. We keep only each website and, when it&apos;s an email address, the
                        username. Passwords and notes never leave your device.
                    </span>
                </p>

                {!parsed && (
                    <div className="space-y-3">
                        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Password manager">
                            {MANAGERS.map((m) => (
                                <button
                                    key={m.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={manager === m.id}
                                    onClick={() => setManager(m.id)}
                                    className={cn(
                                        "rounded-full border px-3 py-1 text-xs transition-colors",
                                        manager === m.id ? "border-foreground/40 bg-foreground/10 text-foreground" : "border-foreground/10 text-foreground/60 hover:text-foreground",
                                    )}
                                >
                                    {m.name}
                                </button>
                            ))}
                        </div>
                        <p className="text-sm text-foreground/70">{steps}</p>

                        <input
                            ref={fileInput}
                            type="file"
                            accept=".csv,.json,text/csv,application/json"
                            className="hidden"
                            onChange={(e) => onFile(e.target.files?.[0])}
                        />
                        <Button className="w-full gap-2" variant="outline" disabled={reading} onClick={() => fileInput.current?.click()}>
                            {reading ? <Spinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                            Choose the export file
                        </Button>
                        {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
                    </div>
                )}

                {parsed && (
                    <div className="space-y-3">
                        <p className="text-sm text-foreground/80">
                            Found <span className="font-medium">{parsed.entries.length}</span> {parsed.entries.length === 1 ? "website" : "websites"} in{" "}
                            {parsed.logins} {parsed.logins === 1 ? "login" : "logins"}
                            {withEmail > 0 && <>, {withEmail} with an email address as the username</>}.
                            {parsed.skipped > 0 && (
                                <span className="text-foreground/55"> {parsed.skipped} skipped (apps, local addresses or no website).</span>
                            )}
                        </p>
                        <ul className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-foreground/10 p-2">
                            {parsed.entries.slice(0, PREVIEW_ROWS).map((e) => (
                                <li key={e.domain} className="flex items-center gap-2 text-sm">
                                    <span className="h-5 w-5 shrink-0 overflow-hidden rounded-full bg-foreground/10">
                                        <ServiceLogo domain={e.domain} name={e.domain} fallbackClassName="text-[9px] text-foreground/55" />
                                    </span>
                                    <span className="truncate">{e.domain}</span>
                                    {e.email && <span className="ml-auto truncate text-xs text-foreground/50">{e.email}</span>}
                                </li>
                            ))}
                            {parsed.entries.length > PREVIEW_ROWS && (
                                <li className="px-1 pt-1 text-xs text-foreground/50">and {parsed.entries.length - PREVIEW_ROWS} more</li>
                            )}
                        </ul>
                        <p className="text-xs text-foreground/55">
                            Accounts already on your list stay as they are. Once added, each one shows how to delete it.
                        </p>
                        <div className="flex justify-between gap-2">
                            <Button variant="ghost" onClick={reset} disabled={add.isPending}>
                                Choose another file
                            </Button>
                            <Button onClick={() => add.mutate(parsed.entries)} disabled={add.isPending} className="gap-2">
                                {add.isPending && <Spinner className="h-4 w-4" />}
                                Add {parsed.entries.length} {parsed.entries.length === 1 ? "account" : "accounts"}
                            </Button>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

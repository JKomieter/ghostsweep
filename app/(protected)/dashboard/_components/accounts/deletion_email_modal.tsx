"use client";

import { allowGmailSendUrl } from "@/utils/google-oauth";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import Input from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { buildDeletionEmail, COUNTRIES } from "@/lib/deletion-request-template";
import { usePaywall } from "../upgrade_paywall";
import { canSendTo, type EmailTrust } from "@/lib/playbook-trust";

type DeletionPlaybook = {
    id: string;
    deletion_url: string | null;
    deletion_email: string | null;
    // Mirrors the deletion_method / deletion_difficulty enums in the database
    deletion_method: "email" | "link" | "manual" | null;
    deletion_difficulty: "easy" | "medium" | "hard" | null;
    steps: Array<string | { step: number; title: string; description: string }> | null;
    data_retention_notes: string | null;
    data_deletion_info: string | null;
    identity_verification_notes: string | null;
    subject_suggestion: string | null;
    confidence: number | null;
    verified_at: string | null;
    email_status: "unchecked" | "confirmed" | "bounced" | "unmonitored" | null;
    email_trust: EmailTrust | null;
};

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    accountId: string;
    serviceName: string;
    domain: string;
    category: string;
    isBreached: boolean;
    /** The address the service account is registered to. */
    userEmail: string | null;
    emailProvider: "gmail" | "outlook" | null;
    /** True when userEmail is a connected Gmail mailbox GhostSweep can send from. */
    senderConnected: boolean;
    playbook: DeletionPlaybook | null;
    /** Free plan with its one free send left: the button says it's free */
    freeSendAvailable?: boolean;
}

type DeletionProfile = { full_name: string; country: string; region?: string | null };

async function fetchProfile(): Promise<DeletionProfile | null> {
    const res = await fetch("/api/deletion_profile");
    if (!res.ok) throw new Error("Couldn't load your details");
    const data = await res.json();
    // The name is optional (it only signs the email); the country picks the law
    return data?.country ? { full_name: data.full_name ?? "", country: data.country, region: data.region ?? null } : null;
}

/** Opens the draft in the user's mail app when GhostSweep can't send it. */
function composeLink(provider: Props["emailProvider"], from: string | null, to: string, subject: string, body: string) {
    if (provider === "gmail") {
        // authuser opens Gmail in the account that owns this service, not the browser's default one
        const params = new URLSearchParams({ view: "cm", fs: "1", to, su: subject, body, ...(from ? { authuser: from } : {}) });
        return { href: `https://mail.google.com/mail/?${params.toString()}`, label: "Open in Gmail" };
    }
    const params = new URLSearchParams({ subject, body }).toString().replace(/\+/g, "%20");
    return { href: `mailto:${encodeURIComponent(to)}?${params}`, label: "Open in email app" };
}

function ProfileStep({
    initial,
    onSaved,
}: {
    initial: DeletionProfile | null;
    onSaved: (profile: DeletionProfile) => void;
}) {
    const [fullName, setFullName] = React.useState(initial?.full_name ?? "");
    const [country, setCountry] = React.useState(initial?.country ?? "");

    const save = useMutation({
        mutationFn: async () => {
            const profile = { full_name: fullName.trim(), country, region: country === "United States" ? initial?.region ?? null : null };
            const res = await fetch("/api/deletion_profile/post", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(profile),
            });
            if (!res.ok) {
                const j = await res.json().catch(() => ({}));
                throw new Error(j?.error || "Couldn't save your details");
            }
            return profile;
        },
        onSuccess: onSaved,
        onError: (e: Error) => toast.error(e.message),
    });

    const canSave = fullName.trim().length > 0 && !!country && !save.isPending;

    return (
        <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
                e.preventDefault();
                if (canSave) save.mutate();
            }}
        >
            <p className="text-xs text-muted-foreground">
                Companies use your name to find your account, and your country decides which privacy law the
                request cites. We only ask once.
            </p>
            <div className="space-y-1">
                <label htmlFor="deletion-full-name" className="text-xs text-muted-foreground">
                    Full name
                </label>
                <Input
                    id="deletion-full-name"
                    value={fullName}
                    onChange={setFullName}
                    autoComplete="name"
                    placeholder="Your name as it appears on your accounts"
                    className="bg-background/60 border-foreground/10 text-sm"
                />
            </div>
            <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Country you live in</label>
                <Select value={country} onValueChange={setCountry}>
                    <SelectTrigger className="w-full bg-background/60 border-foreground/10 text-sm" aria-label="Country you live in">
                        <SelectValue placeholder="Select a country" />
                    </SelectTrigger>
                    <SelectContent className="bg-card border-foreground/20 max-h-72">
                        {COUNTRIES.map((c) => (
                            <SelectItem key={c} value={c}>
                                {c}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>
            <div className="flex justify-end">
                <Button type="submit" size="sm" disabled={!canSave}>
                    {save.isPending ? (
                        <span className="flex items-center gap-2">
                            <Spinner className="h-4 w-4" /> Saving…
                        </span>
                    ) : (
                        "Continue"
                    )}
                </Button>
            </div>
        </form>
    );
}

export default function DeletionEmailModal({
    open,
    onOpenChange,
    accountId,
    serviceName,
    domain,
    category,
    isBreached,
    userEmail,
    emailProvider,
    senderConnected,
    playbook,
    freeSendAvailable = false,
}: Props) {
    const queryClient = useQueryClient();
    const { openPaywall } = usePaywall();
    const toAddress = playbook?.deletion_email ?? "";

    const profileQuery = useQuery({
        queryKey: ["deletion_profile"],
        queryFn: fetchProfile,
        enabled: open,
        staleTime: Infinity,
    });
    const profile = profileQuery.data ?? null;
    const [editingProfile, setEditingProfile] = React.useState(false);

    // Editable draft, re-seeded when the dialog opens or the user's details change (not on every render)
    const [subject, setSubject] = React.useState("");
    const [body, setBody] = React.useState("");
    const draftKey = open && profile ? `${profile.full_name}|${profile.country}|${profile.region ?? ""}` : null;
    const [seededKey, setSeededKey] = React.useState<string | null>(null);

    if (draftKey !== seededKey) {
        setSeededKey(draftKey);
        if (draftKey && profile) {
            const draft = buildDeletionEmail({
                serviceName,
                accountEmail: userEmail,
                fullName: profile.full_name,
                country: profile.country,
                region: profile.region,
            });
            setSubject(draft.subject);
            setBody(draft.body);
        }
        if (!open) setEditingProfile(false);
    }

    const send = useMutation({
        mutationFn: async () => {
            const res = await fetch("/api/deletion_requests/send", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ user_service_id: accountId, subject, body }),
            });
            const j = await res.json().catch(() => ({}));
            if (res.status === 402) return { upgrade: true as const };
            // First send from this Gmail: connecting only allowed reading, so ask Google for send access now
            if (j?.code === "GMAIL_SEND_NOT_ALLOWED" && userEmail) {
                window.location.assign(allowGmailSendUrl(userEmail, window.location.pathname + window.location.search));
                return { upgrade: false as const, redirecting: true as const };
            }
            if (!res.ok) throw new Error(j?.error || "Couldn't send the request");
            return { upgrade: false as const, warning: j?.warning as string | undefined };
        },
        onSuccess: (result) => {
            if ("redirecting" in result) return;
            if (result.upgrade) {
                onOpenChange(false);
                openPaywall("generic");
                return;
            }
            if (result.warning) toast.warning(result.warning);
            else toast.success("Request sent", { description: "We'll follow up for you if they don't reply." });
            onOpenChange(false);
            queryClient.invalidateQueries({ queryKey: ["account_details", accountId] });
            queryClient.invalidateQueries({ queryKey: ["accounts"] });
            queryClient.invalidateQueries({ queryKey: ["deletion_requests"] });
        },
        onError: (e: Error) => toast.error("Couldn't send", { description: e.message }),
    });

    const showProfileStep = !profileQuery.isPending && !profileQuery.isError && (!profile || editingProfile);
    const hasDraft = !!subject.trim() && !!body.trim();
    const compose = toAddress && hasDraft ? composeLink(emailProvider, userEmail, toAddress, subject, body) : null;
    // An address we can't vouch for is the user's call to send, not ours
    const trusted = canSendTo(playbook?.email_trust ?? null);
    const unverified = !!toAddress && !trusted;
    const canSend = senderConnected && trusted && !!toAddress && hasDraft && !send.isPending;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg bg-background border border-foreground/10">
                <DialogHeader className="space-y-2">
                    <DialogTitle className="flex flex-col gap-1">
                        <span className="text-xs text-muted-foreground">Privacy request email</span>
                        <span className="text-lg font-semibold">{serviceName}</span>
                    </DialogTitle>

                    <DialogDescription asChild>
                        <div className="space-y-2">
                            <div className="flex flex-wrap gap-2 items-center">
                                <Badge variant="outline" className="capitalize text-xs text-muted-foreground">
                                    {category}
                                </Badge>
                                {domain && <span className="text-xs text-muted-foreground">{domain}</span>}
                                <Badge
                                    className={cn(
                                        "text-xs",
                                        isBreached
                                            ? "bg-red-500/20 text-red-700 dark:text-red-300 border-red-500/30"
                                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                    )}
                                >
                                    {isBreached ? "Breached" : "No known breach"}
                                </Badge>
                            </div>
                            {!showProfileStep && (
                                <p className="text-xs text-muted-foreground">
                                    {senderConnected
                                        ? "We've drafted this deletion request for you. Review it, then send it from your Gmail."
                                        : "We've drafted this deletion request for you. Review it, then open it in your email app and send it yourself."}
                                </p>
                            )}
                        </div>
                    </DialogDescription>
                </DialogHeader>

                {profileQuery.isPending && open ? (
                    <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
                        <Spinner className="h-4 w-4" /> Loading…
                    </div>
                ) : profileQuery.isError ? (
                    <div className="mt-6 space-y-3 text-xs">
                        <p className="text-red-600 dark:text-red-400">Couldn&apos;t load your details.</p>
                        <Button size="sm" variant="outline" onClick={() => profileQuery.refetch()}>
                            Try again
                        </Button>
                    </div>
                ) : showProfileStep ? (
                    <ProfileStep
                        initial={profile}
                        onSaved={(saved) => {
                            queryClient.setQueryData(["deletion_profile"], saved);
                            setEditingProfile(false);
                        }}
                    />
                ) : (
                    <>
                        {/* From + To */}
                        <div className="mt-4 space-y-3 text-xs">
                            <div className="space-y-1">
                                <div className="text-xs text-muted-foreground">From (your email)</div>
                                <div className="rounded-md border border-foreground/10 bg-background/60 px-3 py-2 font-mono text-[11px] text-emerald-800 dark:text-emerald-200">
                                    {userEmail || "—"}
                                </div>
                            </div>

                            <div className="space-y-1">
                                <div className="text-xs text-muted-foreground">To (service deletion email)</div>
                                <div className="rounded-md border border-foreground/10 bg-background/60 px-3 py-2 font-mono text-[11px] text-emerald-800 dark:text-emerald-200">
                                    {toAddress || "No deletion email in playbook yet"}
                                </div>
                                {unverified && (
                                    <p className="flex items-start gap-1.5 rounded-md border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
                                        <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
                                        <span>
                                            We haven&apos;t confirmed this address belongs to {serviceName}. Check it on their privacy
                                            policy before you send.
                                        </span>
                                    </p>
                                )}
                            </div>

                            <div className="space-y-1">
                                <div className="text-xs text-muted-foreground">Subject (editable)</div>
                                <Input
                                    id="subject"
                                    value={subject}
                                    onChange={setSubject}
                                    className="bg-background/60 border-foreground/10 text-[11px] font-mono"
                                    placeholder="Subject"
                                />
                            </div>
                        </div>

                        {/* Editable body */}
                        <div className="mt-4 space-y-1">
                            <div className="flex items-center justify-between">
                                <div className="text-xs text-muted-foreground">Email body (editable)</div>
                                <button
                                    type="button"
                                    onClick={() => setEditingProfile(true)}
                                    className="text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline"
                                >
                                    Edit name or country
                                </button>
                            </div>
                            <Textarea
                                value={body}
                                onChange={(e) => setBody(e.target.value)}
                                className="min-h-[220px] max-h-64 bg-background/70 border-foreground/10 text-[11px] font-mono leading-relaxed text-foreground"
                                placeholder="Email body"
                            />
                        </div>

                        {/* Actions */}
                        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-[11px] text-muted-foreground max-w-xs">
                                {unverified
                                    ? "Once you've checked the address, send this yourself from your email app."
                                    : senderConnected
                                    ? `Sent from ${userEmail}. If they don't reply, we'll follow up after 7, 14 and 30 days.`
                                    : emailProvider === "gmail"
                                      ? `${userEmail ?? "This address"} isn't connected to GhostSweep, so we can't send from it. Reconnect it in Settings, or send this yourself.`
                                      : "GhostSweep can only send from Gmail for now, so send this one yourself."}
                            </p>

                            <div className="flex shrink-0 gap-2">
                                {compose ? (
                                    <Button size="sm" variant="outline" asChild>
                                        <a href={compose.href} target="_blank" rel="noopener noreferrer">
                                            {compose.label}
                                        </a>
                                    </Button>
                                ) : (
                                    <Button size="sm" variant="outline" disabled>
                                        {emailProvider === "gmail" ? "Open in Gmail" : "Open in email app"}
                                    </Button>
                                )}
                                {senderConnected && trusted && (
                                    <Button size="sm" onClick={() => send.mutate()} disabled={!canSend}>
                                        {send.isPending ? (
                                            <span className="flex items-center gap-2">
                                                <Spinner className="h-4 w-4" /> Sending…
                                            </span>
                                        ) : (
                                            freeSendAvailable ? "Send free with GhostSweep" : "Send with GhostSweep"
                                        )}
                                    </Button>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

"use client";

// Deletion requests v2: send deletion requests for one or more accounts.
//   1. Safety check: what could be lost (money, a sensitive account, one still in use); untick anything.
//   2. Preview: every email in full, editable.
//   3. Consent: the user authorises GhostSweep to send from their Gmail or Outlook. Nothing is sent before this.
// Accounts found in Outlook can be sent from once the user allows it (Mail.Send, asked for only then).
// The requests are queued and sent a few a minute by ghostsweep-api; the company does the deletion.
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { allowOutlookSendUrl } from "@/utils/microsoft-oauth";
import { allowGmailSendUrl } from "@/utils/google-oauth";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/spinner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Input from "@/components/ui/input";
import ServiceLogo from "@/components/service-logo";
import { cn } from "@/lib/utils";
import { COUNTRIES, US_STATES } from "@/lib/deletion-request-template";
import { formatDay } from "@/lib/deletion-status";
import { SEND_SPACING_SECONDS } from "@/lib/deletion-send-policy";
import { usePaywall } from "../upgrade_paywall";

type Warning = { kind: "money" | "subscription" | "sensitive" | "recent"; message: string };

type PreviewAccount = {
    user_service_id: string;
    service_name: string;
    domain: string | null;
    logo_url: string | null;
    category: string | null;
    account_email: string | null;
    sender_provider: "gmail" | "outlook" | null;
    eligible: boolean;
    code: string | null;
    reason: string | null;
    warnings: Warning[];
    draft: { from: string | null; to: string | null; subject: string; body: string } | null;
};

type Preview = {
    accounts: PreviewAccount[];
    profile: { full_name: string | null; country: string | null; region: string | null; jurisdiction_label: string };
    plan: {
        plan: "free" | "buster" | "pro" | "sentinel";
        has_paid_access: boolean;
        /** "monthly" (Free), "pass" (Buster), "unlimited" (Pro) */
        allowance: "monthly" | "pass" | "unlimited";
        /** Requests left; null when unlimited */
        left: number | null;
        limit: number | null;
        resets_at: string | null;
        /** Other accounts ready for a request (limited plans only) */
        more_waiting: number | null;
        /** Pro: GhostSweep sends the follow-up itself */
        auto_follow_up: boolean;
    };
    consent_text: string;
    consent_text_auto_follow_up: string | null;
};

type Step = "check" | "preview" | "confirm";

async function fetchPreview(ids: string[]): Promise<Preview> {
    const res = await fetch("/api/deletion_requests/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_service_ids: ids }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Couldn't prepare your requests");
    return data;
}

/** The last send time when the daily cap pushed it more than an hour out, else null. */
function laterDayOf(queued: { scheduled_send_at: string }[]): string | null {
    const last = queued.map((q) => q.scheduled_send_at).sort().pop();
    return last && new Date(last).getTime() - Date.now() > 60 * 60 * 1000 ? last : null;
}

function plural(n: number, word: string) {
    return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function AccountHeader({ a }: { a: PreviewAccount }) {
    return (
        <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded bg-foreground/5">
                <ServiceLogo src={a.logo_url} domain={a.domain ?? ""} name={a.service_name} fallbackClassName="text-[10px] font-bold text-foreground/55" />
            </span>
            <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{a.service_name}</p>
                {a.account_email && <p className="truncate text-xs text-foreground/55">{a.account_email}</p>}
            </div>
        </div>
    );
}

/** Country (and US state) decide which law the request cites. Saving rewrites the drafts. */
function LocationForm({ profile, onSaved, onCancel }: { profile: Preview["profile"]; onSaved: () => void; onCancel: () => void }) {
    const [country, setCountry] = React.useState(profile.country ?? "");
    const [region, setRegion] = React.useState(profile.region ?? "");
    const [fullName, setFullName] = React.useState(profile.full_name ?? "");
    const save = useMutation({
        mutationFn: async () => {
            const res = await fetch("/api/deletion_profile/post", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    full_name: fullName.trim() || null,
                    country,
                    region: country === "United States" ? region || null : null,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Couldn't save your details");
        },
        onSuccess: onSaved,
        onError: (e: Error) => toast.error(e.message),
    });

    return (
        <div className="space-y-3 rounded-lg border border-foreground/10 bg-foreground/[0.02] p-3">
            <p className="text-xs text-foreground/60">
                Where you live decides which privacy law your requests cite. Saving rewrites the drafts below, so any edits are lost.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
                <Select value={country} onValueChange={(v) => { setCountry(v); if (v !== "United States") setRegion(""); }}>
                    <SelectTrigger className="w-full text-sm" aria-label="Country you live in">
                        <SelectValue placeholder="Country you live in" />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                        {COUNTRIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                </Select>
                {country === "United States" && (
                    <Select value={region} onValueChange={setRegion}>
                        <SelectTrigger className="w-full text-sm" aria-label="State">
                            <SelectValue placeholder="State" />
                        </SelectTrigger>
                        <SelectContent className="max-h-72">
                            {US_STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                        </SelectContent>
                    </Select>
                )}
            </div>
            <div className="space-y-1">
                <label htmlFor="deletion-sign-name" className="text-xs text-foreground/60">Name to sign with (optional)</label>
                <Input id="deletion-sign-name" value={fullName} onChange={setFullName} autoComplete="name" className="text-sm" />
            </div>
            <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={onCancel} disabled={save.isPending}>Cancel</Button>
                <Button size="sm" onClick={() => save.mutate()} disabled={!country || save.isPending}>
                    {save.isPending ? <Spinner className="h-4 w-4" /> : "Save"}
                </Button>
            </div>
        </div>
    );
}

export default function SendRequestsDialog({
    open,
    onOpenChange,
    userServiceIds,
    onQueued,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    userServiceIds: string[];
    onQueued?: () => void;
}) {
    const queryClient = useQueryClient();
    const { openPaywall } = usePaywall();
    const idsKey = userServiceIds.join(",");

    const preview = useQuery({
        queryKey: ["deletion_request_preview", idsKey],
        queryFn: () => fetchPreview(userServiceIds),
        enabled: open && userServiceIds.length > 0,
        staleTime: 0,
        gcTime: 0,
        refetchOnWindowFocus: false,
    });

    const [step, setStep] = React.useState<Step>("check");
    const [included, setIncluded] = React.useState<Set<string>>(new Set());
    const [drafts, setDrafts] = React.useState<Record<string, { subject: string; body: string }>>({});
    const [consent, setConsent] = React.useState(false);
    const [autoFollowUp, setAutoFollowUp] = React.useState(true);
    const [editingLocation, setEditingLocation] = React.useState(false);

    // Seed from each fresh preview (not on every render); reset when the dialog closes
    const seedKey = open && preview.data ? `${idsKey}|${preview.dataUpdatedAt}` : null;
    const [seeded, setSeeded] = React.useState<string | null>(null);
    if (seedKey !== seeded) {
        setSeeded(seedKey);
        if (seedKey && preview.data) {
            const eligible = preview.data.accounts.filter((a) => a.eligible);
            setIncluded((prev) => {
                // Keep the user's unticks across a redraft
                const kept = eligible.filter((a) => prev.size === 0 || prev.has(a.user_service_id));
                return new Set((kept.length ? kept : eligible).map((a) => a.user_service_id));
            });
            setDrafts(Object.fromEntries(eligible.map((a) => [a.user_service_id, { subject: a.draft!.subject, body: a.draft!.body }])));
        }
        if (!open) {
            setStep("check");
            setIncluded(new Set());
            setDrafts({});
            setConsent(false);
            setAutoFollowUp(true);
            setEditingLocation(false);
        }
    }

    const data = preview.data;
    const accounts = data?.accounts ?? [];
    const chosen = accounts.filter((a) => a.eligible && included.has(a.user_service_id));
    const left = data?.plan.left ?? null;
    const overLimit = left !== null && chosen.length > left;
    const useAutoFollowUp = !!data?.plan.auto_follow_up && autoFollowUp;
    // Accounts that won't get a request on this plan: the ones ticked over the limit, plus the rest waiting
    const waiting = left === null ? 0 : Math.max(0, chosen.length - left) + (data?.plan.more_waiting ?? 0);

    const queue = useMutation({
        mutationFn: async () => {
            const res = await fetch("/api/deletion_requests/queue", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    consent,
                    auto_follow_up: useAutoFollowUp,
                    requests: chosen.map((a) => ({ user_service_id: a.user_service_id, ...drafts[a.user_service_id] })),
                }),
            });
            const body = await res.json().catch(() => ({}));
            if (res.status === 402) return { upgrade: true as const, message: body.error as string };
            if (res.status === 409 && body.code === "NOT_ELIGIBLE") return { stale: true as const, message: body.error as string };
            if (!res.ok) throw new Error(body.error || "Couldn't queue your requests");
            const queued = (body.queued ?? []) as { scheduled_send_at: string }[];
            return { count: queued.length, laterDay: laterDayOf(queued) };
        },
        onSuccess: (result) => {
            if ("upgrade" in result) {
                toast.error(result.message);
                onOpenChange(false);
                openPaywall("deletions");
                return;
            }
            if ("stale" in result) {
                toast.error(result.message);
                setStep("check");
                preview.refetch();
                return;
            }
            toast.success(`${plural(result.count, "request")} queued`, {
                description: result.laterDay
                    ? `We'll send them from your ${mailbox}, a few a minute. The last goes out ${formatDay(result.laterDay)}.`
                    : `We'll send them from your ${mailbox} over the next few minutes, then track the replies.`,
            });
            queryClient.invalidateQueries({ queryKey: ["accounts"] });
            queryClient.invalidateQueries({ queryKey: ["account_details"] });
            queryClient.invalidateQueries({ queryKey: ["deletion_requests"] });
            onOpenChange(false);
            onQueued?.();
        },
        onError: (e: Error) => toast.error("Couldn't queue your requests", { description: e.message }),
    });

    const toggle = (id: string, on: boolean) =>
        setIncluded((prev) => {
            const next = new Set(prev);
            if (on) next.add(id);
            else next.delete(id);
            return next;
        });

    const setDraft = (id: string, patch: Partial<{ subject: string; body: string }>) =>
        setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

    // "Gmail", "Outlook", or "email" when the picked accounts use both
    const providers = new Set(chosen.map((a) => a.sender_provider));
    const mailbox = providers.size === 1 && providers.has("outlook") ? "Outlook" : providers.size === 1 && providers.has("gmail") ? "Gmail" : "email";

    const draftsValid = chosen.every((a) => {
        const d = drafts[a.user_service_id];
        return d && d.subject.trim().length > 0 && d.body.trim().length >= 20;
    });

    return (
        <Dialog open={open} onOpenChange={(o) => !queue.isPending && onOpenChange(o)}>
            <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto bg-background border border-foreground/10">
                <DialogHeader className="space-y-1">
                    <DialogTitle>
                        {step === "check" ? "Send deletion requests" : step === "preview" ? "Review your emails" : `Send from your ${mailbox}`}
                    </DialogTitle>
                    <DialogDescription>
                        GhostSweep sends each request from the inbox the account was found in, and tracks the reply. The company does the deletion.
                    </DialogDescription>
                    <ol className="flex gap-2 pt-1 text-[11px] text-foreground/50" aria-label="Steps">
                        {(["check", "preview", "confirm"] as Step[]).map((s, i) => (
                            <li key={s} className={cn(step === s && "font-medium text-foreground")}>
                                {i + 1}. {s === "check" ? "Safety check" : s === "preview" ? "Preview" : "Send"}
                            </li>
                        ))}
                    </ol>
                </DialogHeader>

                {preview.isPending ? (
                    <div className="flex items-center gap-2 py-8 text-sm text-foreground/60">
                        <Spinner className="h-4 w-4" /> Checking your accounts…
                    </div>
                ) : preview.isError ? (
                    <div className="space-y-3 py-6 text-sm">
                        <p className="text-red-600 dark:text-red-400">{(preview.error as Error).message}</p>
                        <Button size="sm" variant="outline" onClick={() => preview.refetch()}>Try again</Button>
                    </div>
                ) : step === "check" ? (
                    <div className="space-y-4">
                        {data && data.plan.left !== null && (
                            <div className={cn(
                                "rounded-lg border p-3 text-sm",
                                overLimit || data.plan.left === 0 ? "border-amber-500/30 bg-amber-500/5" : "border-foreground/10 bg-foreground/[0.02]",
                            )}>
                                <p className="text-foreground/80">
                                    {data.plan.allowance === "pass"
                                        ? `Buster Pass: ${plural(data.plan.left, "request")} left of ${data.plan.limit}.`
                                        : `Free plan: ${plural(data.plan.left, "request")} left this month${data.plan.resets_at ? ` (resets ${formatDay(data.plan.resets_at)})` : ""}.`}
                                    {overLimit && ` Untick ${chosen.length - data.plan.left}, or upgrade to Pro for unlimited requests.`}
                                </p>
                                {(overLimit || data.plan.left === 0 || waiting > 0) && (
                                    <div className="mt-2 space-y-2">
                                        {waiting > 0 && (
                                            <p className="font-medium text-foreground">
                                                You have {plural(waiting, "more account")} waiting for a deletion request.
                                            </p>
                                        )}
                                        <p className="text-foreground/65">
                                            Pro sends as many as you need and follows up automatically when a company goes quiet.
                                        </p>
                                        <Button size="sm" onClick={() => { onOpenChange(false); openPaywall("deletions"); }}>
                                            Upgrade to Pro for unlimited requests
                                        </Button>
                                    </div>
                                )}
                            </div>
                        )}

                        <ul className="space-y-2">
                            {accounts.map((a) => (
                                <li
                                    key={a.user_service_id}
                                    className={cn(
                                        "rounded-lg border p-3",
                                        a.eligible ? "border-foreground/10" : "border-foreground/5 bg-foreground/[0.02] opacity-75",
                                    )}
                                >
                                    <div className="flex items-start gap-3">
                                        <Checkbox
                                            className="mt-1"
                                            checked={a.eligible && included.has(a.user_service_id)}
                                            disabled={!a.eligible}
                                            onCheckedChange={(v) => toggle(a.user_service_id, !!v)}
                                            aria-label={`Send a request to ${a.service_name}`}
                                        />
                                        <div className="min-w-0 flex-1 space-y-2">
                                            <AccountHeader a={a} />
                                            {!a.eligible && <p className="text-xs text-foreground/60">{a.reason}</p>}
                                            {a.code === "OUTLOOK_SEND_NOT_ALLOWED" && a.account_email && (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-7 text-xs"
                                                    onClick={() =>
                                                        window.location.assign(
                                                            allowOutlookSendUrl(a.account_email!, window.location.pathname + window.location.search),
                                                        )
                                                    }
                                                >
                                                    Allow sending from Outlook
                                                </Button>
                                            )}
                                            {a.code === "GMAIL_SEND_NOT_ALLOWED" && a.account_email && (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-7 text-xs"
                                                    onClick={() =>
                                                        window.location.assign(
                                                            allowGmailSendUrl(a.account_email!, window.location.pathname + window.location.search),
                                                        )
                                                    }
                                                >
                                                    Allow sending from Gmail
                                                </Button>
                                            )}
                                            {a.warnings.length > 0 && (
                                                <ul className="space-y-1">
                                                    {a.warnings.map((w, i) => (
                                                        <li key={i} className="flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                                                            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
                                                            {w.message}
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                            {a.eligible && a.warnings.length === 0 && (
                                                <p className="flex items-center gap-1.5 text-xs text-foreground/55">
                                                    <CheckCircle2 className="h-3.5 w-3.5" /> Nothing to watch out for that we know of.
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </li>
                            ))}
                        </ul>

                        <div className="flex items-center justify-between gap-3">
                            <p className="text-xs text-foreground/55">
                                {chosen.length === 0 ? "Nothing selected." : `${plural(chosen.length, "request")} selected.`}
                            </p>
                            <Button onClick={() => setStep("preview")} disabled={chosen.length === 0 || overLimit}>
                                Preview {chosen.length === 1 ? "email" : "emails"}
                            </Button>
                        </div>
                    </div>
                ) : step === "preview" ? (
                    <div className="space-y-4">
                        {editingLocation && data ? (
                            <LocationForm
                                profile={data.profile}
                                onCancel={() => setEditingLocation(false)}
                                onSaved={() => {
                                    setEditingLocation(false);
                                    preview.refetch();
                                }}
                            />
                        ) : (
                            <p className="text-xs text-foreground/60">
                                Your requests cite: <span className="font-medium text-foreground">{data?.profile.jurisdiction_label}</span>
                                {!data?.profile.country && " (set where you live to cite your local privacy law)"}.{" "}
                                <button type="button" className="text-emerald-700 dark:text-emerald-400 hover:underline" onClick={() => setEditingLocation(true)}>
                                    Change
                                </button>
                            </p>
                        )}

                        {preview.isFetching && (
                            <p className="flex items-center gap-2 text-xs text-foreground/60"><Spinner className="h-3.5 w-3.5" /> Updating drafts…</p>
                        )}

                        {chosen.map((a) => {
                            const d = drafts[a.user_service_id];
                            if (!d || !a.draft) return null;
                            return (
                                <section key={a.user_service_id} className="space-y-2 rounded-lg border border-foreground/10 p-3">
                                    <AccountHeader a={a} />
                                    <dl className="grid grid-cols-[3.5rem_1fr] gap-x-2 gap-y-1 text-xs">
                                        <dt className="text-foreground/55">From</dt>
                                        <dd className="truncate font-mono text-foreground/80">{a.draft.from}</dd>
                                        <dt className="text-foreground/55">To</dt>
                                        <dd className="truncate font-mono text-foreground/80">{a.draft.to}</dd>
                                    </dl>
                                    <div className="space-y-1">
                                        <label htmlFor={`subject-${a.user_service_id}`} className="text-xs text-foreground/55">Subject</label>
                                        <Input
                                            id={`subject-${a.user_service_id}`}
                                            value={d.subject}
                                            onChange={(v) => setDraft(a.user_service_id, { subject: typeof v === "function" ? v(d.subject) : v })}
                                            className="text-xs font-mono"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label htmlFor={`body-${a.user_service_id}`} className="text-xs text-foreground/55">Message</label>
                                        <Textarea
                                            id={`body-${a.user_service_id}`}
                                            value={d.body}
                                            onChange={(e) => setDraft(a.user_service_id, { body: e.target.value })}
                                            className="min-h-[220px] text-xs font-mono leading-relaxed"
                                        />
                                    </div>
                                </section>
                            );
                        })}

                        <div className="flex justify-between gap-3">
                            <Button variant="ghost" onClick={() => setStep("check")}>Back</Button>
                            <Button onClick={() => setStep("confirm")} disabled={!draftsValid || editingLocation || preview.isFetching}>
                                Continue
                            </Button>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <ul className="space-y-1 rounded-lg border border-foreground/10 p-3 text-sm">
                            {chosen.map((a) => (
                                <li key={a.user_service_id} className="flex justify-between gap-3">
                                    <span className="truncate text-foreground">{a.service_name}</span>
                                    <span className="truncate font-mono text-xs text-foreground/55">{a.draft?.to}</span>
                                </li>
                            ))}
                        </ul>
                        <p className="text-xs text-foreground/60">
                            We send about {Math.round(60 / SEND_SPACING_SECONDS)} a minute from the email address each account uses, never all at once.
                            You&apos;ll see each one in your Sent folder. We read only the reply threads of these emails to tell you when a company answers.
                        </p>
                        {data?.plan.auto_follow_up && (
                            <label className="flex items-start gap-3 rounded-lg border border-foreground/10 p-3 text-sm">
                                <Checkbox className="mt-0.5" checked={autoFollowUp} onCheckedChange={(v) => { setAutoFollowUp(!!v); setConsent(false); }} />
                                <span>
                                    <span className="font-medium text-foreground">Follow up automatically</span>
                                    <span className="block text-foreground/60">
                                        If a company hasn&apos;t confirmed by its deadline, we send one follow-up in the same thread. Untick to check it yourself first.
                                    </span>
                                </span>
                            </label>
                        )}
                        <label className="flex items-start gap-3 rounded-lg border border-foreground/10 p-3 text-sm">
                            <Checkbox className="mt-0.5" checked={consent} onCheckedChange={(v) => setConsent(!!v)} />
                            <span>{useAutoFollowUp ? data?.consent_text_auto_follow_up : data?.consent_text}</span>
                        </label>
                        <div className="flex justify-between gap-3">
                            <Button variant="ghost" onClick={() => setStep("preview")} disabled={queue.isPending}>Back</Button>
                            <Button onClick={() => queue.mutate()} disabled={!consent || queue.isPending || chosen.length === 0}>
                                {queue.isPending ? (
                                    <span className="flex items-center gap-2"><Spinner className="h-4 w-4" /> Sending…</span>
                                ) : (
                                    `Send ${plural(chosen.length, "request")}`
                                )}
                            </Button>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

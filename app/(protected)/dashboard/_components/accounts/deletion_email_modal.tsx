"use client";

import * as React from "react";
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
import { cn } from "@/lib/utils";
import Input from "@/components/ui/input";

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
};

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    accountId: string;
    serviceName: string;
    domain: string;
    category: string;
    isBreached: boolean;
    userEmail: string | null;
    playbook: DeletionPlaybook | null;
}

// A plain draft the user reviews and sends from Gmail themselves.
// To be replaced by a jurisdiction-specific template once GhostSweep sends requests itself.
function buildDraft(serviceName: string, accountEmail: string | null, subjectSuggestion: string | null) {
    const subject = subjectSuggestion?.trim() || `Request to delete my ${serviceName} account and personal data`;
    const body = [
        `Hello ${serviceName} team,`,
        "",
        `I'm writing to request that you delete my ${serviceName} account and all personal data you hold about me.`,
        ...(accountEmail ? ["", `The account is registered to this email address: ${accountEmail}`] : []),
        "",
        "I'm making this request under applicable data protection law, including Article 17 of the GDPR (right to erasure) and the California Consumer Privacy Act (right to delete), where they apply.",
        "",
        "Please:",
        "- Delete my account and the personal data associated with it",
        "- Confirm in writing once the deletion is complete",
        "- Let me know if you need anything further to verify my identity",
        "",
        "Thank you,",
    ].join("\n");
    return { subject, body };
}

export default function DeletionEmailModal({
    open,
    onOpenChange,
    serviceName,
    domain,
    category,
    isBreached,
    userEmail,
    playbook,
}: Props) {
    const toAddress = playbook?.deletion_email ?? "";

    // Editable fields, re-seeded from the draft each time the dialog opens (edits survive re-renders)
    const [subject, setSubject] = React.useState("");
    const [body, setBody] = React.useState("");
    const [wasOpen, setWasOpen] = React.useState(false);

    if (open !== wasOpen) {
        setWasOpen(open);
        if (open) {
            const draft = buildDraft(serviceName, userEmail, playbook?.subject_suggestion ?? null);
            setSubject(draft.subject);
            setBody(draft.body);
        }
    }

    // Gmail compose URL. authuser opens the compose window in the account that owns
    // this service, not whichever Google account is the browser's default.
    const composeUrl =
        subject.trim() && body.trim() && toAddress
            ? (() => {
                  const params = new URLSearchParams({
                      view: "cm",
                      fs: "1",
                      to: toAddress,
                      su: subject,
                      body: body,
                      ...(userEmail ? { authuser: userEmail } : {}),
                  });
                  return `https://mail.google.com/mail/?${params.toString()}`;
              })()
            : "";

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg bg-background border border-foreground/10">
                <DialogHeader className="space-y-2">
                    <DialogTitle className="flex flex-col gap-1">
                        <span className="text-xs text-muted-foreground">
                            Privacy request email
                        </span>
                        <span className="text-lg font-semibold">{serviceName}</span>
                    </DialogTitle>

                    <DialogDescription className="space-y-2">
                        <div className="flex flex-wrap gap-2 items-center">
                            <Badge
                                variant="outline"
                                className="capitalize text-xs text-muted-foreground"
                            >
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

                        <p className="text-xs text-muted-foreground">
                            We&apos;ve drafted this deletion request for you. Review it, then open it in Gmail and send it yourself.
                        </p>
                    </DialogDescription>
                </DialogHeader>

                {/* From + To */}
                <div className="mt-4 space-y-3 text-xs">
                    <div className="space-y-1">
                        <div className="text-xs text-muted-foreground">
                            From (your email)
                        </div>
                        <div className="rounded-md border border-foreground/10 bg-background/60 px-3 py-2 font-mono text-[11px] text-emerald-800 dark:text-emerald-200">
                            {userEmail || "—"}
                        </div>
                    </div>

                    <div className="space-y-1">
                        <div className="text-xs text-muted-foreground">
                            To (service deletion email)
                        </div>
                        <div className="rounded-md border border-foreground/10 bg-background/60 px-3 py-2 font-mono text-[11px] text-emerald-800 dark:text-emerald-200">
                            {toAddress || "No deletion email in playbook yet"}
                        </div>
                    </div>

                    {/* Editable subject */}
                    <div className="space-y-1">
                        <div className="text-xs text-muted-foreground">
                            Subject (editable)
                        </div>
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
                    <div className="text-xs text-muted-foreground">
                        Email body (editable)
                    </div>

                    <Textarea
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        className="min-h-[220px] max-h-64 bg-background/70 border-foreground/10 text-[11px] font-mono leading-relaxed text-foreground"
                        placeholder="Email body"
                    />
                </div>

                {/* Actions */}
                <div className="mt-5 flex items-center justify-between gap-3">
                    <p className="text-[11px] text-muted-foreground max-w-xs">
                        Nothing is sent until you hit send in Gmail.
                    </p>

                    <div className="flex gap-2">
                        {composeUrl ? (
                            <Button size="sm" variant="outline" asChild>
                                <a href={composeUrl} target="_blank" rel="noopener noreferrer">
                                    Open in Gmail
                                </a>
                            </Button>
                        ) : (
                            <Button size="sm" variant="outline" disabled>
                                Open in Gmail
                            </Button>
                        )}
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}

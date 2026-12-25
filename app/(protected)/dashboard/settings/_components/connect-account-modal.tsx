"use client";

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { connectInboxUrl } from "@/lib/connect-inbox";
import { ShieldCheck, Eye, ChevronRight, Loader2 } from "lucide-react";
import { useState } from "react";

// Google and Microsoft brand icons
export function GoogleIcon({ className }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
        </svg>
    );
}

export function MicrosoftIcon({ className }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M1 1h10v10H1V1z" fill="#F25022"/>
            <path d="M13 1h10v10H13V1z" fill="#7FBA00"/>
            <path d="M1 13h10v10H1V13z" fill="#00A4EF"/>
            <path d="M13 13h10v10H13V13z" fill="#FFB900"/>
        </svg>
    );
}

export default function ConnectAccountModal({
    open,
    onOpenChangeAction,
}: {
    open: boolean;
    onOpenChangeAction: (open: boolean) => void;
}) {
    const [connecting, setConnecting] = useState<"google" | "microsoft" | null>(null);

    const handleConnectGoogle = () => {
        setConnecting("google");
        window.location.href = connectInboxUrl("gmail");
    };

    const handleConnectMicrosoft = () => {
        setConnecting("microsoft");
        window.location.href = connectInboxUrl("outlook");
    };

    const providers = [
        {
            id: "google" as const,
            title: "Connect with Google",
            sub: "Gmail, Google Workspace",
            Icon: GoogleIcon,
            onClick: handleConnectGoogle,
        },
        {
            id: "microsoft" as const,
            title: "Connect with Microsoft",
            sub: "Outlook, Hotmail, Office 365",
            Icon: MicrosoftIcon,
            onClick: handleConnectMicrosoft,
        },
    ];

    return (
        <Dialog open={open} onOpenChange={onOpenChangeAction}>
            <DialogContent className="max-h-[90vh] overflow-y-auto border border-border bg-card sm:max-w-lg">
                <DialogHeader className="space-y-2">
                    <DialogTitle className="text-xl font-semibold tracking-tight">Connect an inbox</DialogTitle>
                    <DialogDescription className="text-sm leading-relaxed text-foreground/60">
                        Link your Gmail or Outlook account so GhostSweep can scan for services,
                        subscriptions, and data breaches. We look for sign-up, receipt, and security
                        emails.
                    </DialogDescription>
                </DialogHeader>

                <div className="mt-2 space-y-5">
                    {/* Provider buttons */}
                    <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                        {providers.map(({ id, title, sub, Icon, onClick }) => (
                            <button
                                key={id}
                                type="button"
                                onClick={onClick}
                                disabled={connecting !== null}
                                className="group flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-foreground/[0.03] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
                                    <Icon className="h-5 w-5" />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-medium text-foreground">{title}</span>
                                    <span className="block text-xs text-foreground/55">{sub}</span>
                                </span>
                                {connecting === id ? (
                                    <Loader2 className="h-4 w-4 animate-spin text-foreground/45" />
                                ) : (
                                    <ChevronRight className="h-4 w-4 text-foreground/35 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground/60" />
                                )}
                            </button>
                        ))}
                    </div>

                    {/* What each permission on Google's or Microsoft's screen is for, in plain words */}
                    <div className="space-y-3">
                        <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">What you&apos;re allowing, and why</p>
                        <ul className="space-y-2.5 text-[13px] leading-relaxed text-foreground/60">
                            <li>
                                <span className="font-medium text-foreground">Read your email.</span>{" "}
                                To find the accounts, subscriptions, gift cards and security alerts in your inbox. We keep only
                                what we find (like a service&apos;s name, a date or an amount), never full messages.
                            </li>
                            <li>
                                <span className="font-medium text-foreground">See your email address.</span>{" "}
                                To know which inbox you connected and check that address against known data breaches.
                            </li>
                            <li>
                                <span className="font-medium text-foreground">Stay connected.</span>{" "}
                                So a scan keeps running after you close the tab. Disconnect any time in Settings and we lose access.
                            </li>
                            <li>
                                <span className="font-medium text-foreground">Not asked now: sending email.</span>{" "}
                                Only if you choose to send a deletion request do we ask, at that moment. Then we send only the
                                requests you approve, from your own address.
                            </li>
                        </ul>
                        <p className="text-[13px] leading-relaxed text-foreground/60">
                            We never delete, move, label or change your email. Sign-in uses Google&apos;s and Microsoft&apos;s official OAuth.
                        </p>
                    </div>

                    {/* Trust marks and cancel */}
                    <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-foreground/55">
                            <span className="inline-flex items-center gap-1.5">
                                <Eye className="h-3.5 w-3.5 text-primary" />
                                Never changes your inbox
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                                CASA Tier 2 Certified
                            </span>
                        </div>
                        <Button
                            variant="ghost"
                            onClick={() => onOpenChangeAction(false)}
                            disabled={connecting !== null}
                        >
                            Cancel
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}

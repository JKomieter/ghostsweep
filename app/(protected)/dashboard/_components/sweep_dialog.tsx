"use client";

import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { connectInboxUrl } from "@/lib/connect-inbox";
import AccountSelect from "./account_select";
import { Loader2, RefreshCw } from "lucide-react";
import { GmailLogo, OutLookLogo } from "@/svgs";
import { FREE_ACCOUNT_PREVIEW, scanCreditsLabel } from "@/lib/plans";
import { UpgradeTrigger } from "./upgrade_paywall";

type LatestSweep = {
  status: "pending" | "processing" | "completed" | "failed" | "cancelled" | null;
  phaseLabel?: string | null;
  phaseStep?: number | null;
  phaseCount?: number | null;
  messagesProcessed?: number | null;
  progress?: number | null;
};

type GmailAccount = { id: string; gmail_address: string };
type MicrosoftAccount = { id: string; outlook_address: string };

// Half of full scans take 5 to 23 minutes (measured December 2026)
const USUAL_TIME = "5 to 25 minutes";

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-6 py-2.5">
      <dt className="shrink-0 text-foreground/65">{label}</dt>
      <dd className="text-right text-foreground">{children}</dd>
    </div>
  );
}

export default function SweepDialog({
  open,
  onOpenChangeAction,
  isInProgress,
  latestSweep,
  getElapsedMinutesAction,
  connectedEmail,
  gmailAccounts,
  microsoftAccounts,
  selectedEmail,
  selectedProvider,
  onChangeSelectedAction,
  planIsFree,
  scanCreditsRemaining,
  isConnecting,
    onStartConnectAction,
  onSweepAction,
  onScanAllAction,
  inboxCount = 0,
  onCancelAction,
  isCancelling,
}: {
  open: boolean;
  onOpenChangeAction: (open: boolean) => void;
  isInProgress: boolean;
  latestSweep?: LatestSweep;
  getElapsedMinutesAction: () => number;
  connectedEmail: string | null;
  gmailAccounts: GmailAccount[];
  microsoftAccounts: MicrosoftAccount[];
  selectedEmail: string;
  selectedProvider: "gmail" | "outlook" | null;
  onChangeSelectedAction: (email: string, provider: "gmail" | "outlook") => void;
  planIsFree: boolean;
  scanCreditsRemaining?: number;
  isConnecting: boolean;
  onStartConnectAction: () => void;
  onSweepAction: () => void;
  /** "Scan all inboxes": queues every connected inbox, one summary email at the end */
  onScanAllAction?: () => void;
  inboxCount?: number;
  onCancelAction: () => void;
  isCancelling: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChangeAction}>
      <DialogContent className="bg-background border border-foreground/10 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base md:text-lg">
            {isInProgress ? "Scanning your inbox" : connectedEmail ? "Scan your inbox" : "Run a GhostSweep"}
          </DialogTitle>
          <DialogDescription className="text-sm text-foreground/65">
            {isInProgress ? (
              <>You can close this window. We&apos;ll email you when it&apos;s done.</>
            ) : (
              <>
                We&apos;ll scan your inbox for sign-up, receipt and security emails to detect services and known breaches. We never change your email or keep full messages.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-3 space-y-4 text-sm">
          {!isInProgress && connectedEmail && (
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Inbox to scan</label>
              <AccountSelect
                gmailAccounts={gmailAccounts}
                microsoftAccounts={microsoftAccounts}
                valueEmail={selectedEmail || null}
                valueProvider={selectedProvider}
                onChangeAction={(email, provider) => onChangeSelectedAction(email, provider)}
              />
            </div>
          )}

          {isInProgress ? (
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="flex items-center gap-2 font-medium text-foreground">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                  {latestSweep?.phaseLabel ?? "Scanning…"}
                </span>
                {typeof latestSweep?.progress === "number" && (
                  <span className="font-semibold tabular-nums text-foreground">{latestSweep.progress}%</span>
                )}
              </div>
              {typeof latestSweep?.progress === "number" && (
                <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
                  <div className="h-full bg-primary transition-all duration-300" style={{ width: `${latestSweep.progress}%` }} />
                </div>
              )}
              <dl className="divide-y divide-border border-y border-border">
                {!!latestSweep?.phaseStep && !!latestSweep?.phaseCount && (
                  <DetailRow label="Step">{latestSweep.phaseStep} of {latestSweep.phaseCount}</DetailRow>
                )}
                {typeof latestSweep?.messagesProcessed === "number" && (
                  <DetailRow label="Checked in this step">{latestSweep.messagesProcessed.toLocaleString()}</DetailRow>
                )}
                {getElapsedMinutesAction() > 0 && (
                  <DetailRow label="Running for">{getElapsedMinutesAction()} minute{getElapsedMinutesAction() !== 1 ? "s" : ""}</DetailRow>
                )}
                <DetailRow label="Usually takes">{USUAL_TIME}</DetailRow>
              </dl>
            </div>
          ) : connectedEmail ? (
            <>
              <dl className="divide-y divide-border border-y border-border">
                <DetailRow label="Usually takes">{USUAL_TIME}. We&apos;ll email you when it&apos;s done.</DetailRow>
                <DetailRow label="Subscriptions and trials">
                  {planIsFree ? "Last 2 years" : "Last 5 years"}
                  {planIsFree && (
                    <UpgradeTrigger
                      reason="generic"
                      className="mt-0.5 block font-medium text-primary underline underline-offset-2 hover:text-primary/80"
                    >
                      Upgrade for 5 years
                    </UpgradeTrigger>
                  )}
                </DetailRow>
                {planIsFree && <DetailRow label="Accounts shown">Up to {FREE_ACCOUNT_PREVIEW} on the Free plan</DetailRow>}
                {!planIsFree && scanCreditsRemaining !== undefined && (
                  <DetailRow label="Scans left">{scanCreditsLabel(scanCreditsRemaining)}</DetailRow>
                )}
              </dl>
            </>
          ) : (
            <>
              <p className="font-medium text-foreground">You haven&apos;t connected an email account yet.</p>
              <p className="text-foreground/60">Connect Gmail or Outlook so GhostSweep can find the accounts in your inbox.</p>
            </>
          )}

          {!isInProgress && (
            <div className={connectedEmail ? "space-y-2" : "space-y-2 rounded-lg border border-border bg-card p-4"}>
              {!connectedEmail ? (
                <>
                  <p className="font-medium text-foreground">What connecting allows:</p>
                  <div className="space-y-3 text-sm text-foreground/70">
                    <div className="flex gap-2">
                      <span className="text-primary">✓</span>
                      <div>
                        <span className="font-medium text-foreground">Read your email</span>
                        <p className="text-foreground/60">To find your accounts, subscriptions, gift cards and security alerts. We keep what we find, not your messages.</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <span className="text-primary">✓</span>
                      <div>
                        <span className="font-medium text-foreground">See your email address</span>
                        <p className="text-foreground/60">To know which inbox is connected and check it against known breaches.</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <span className="text-foreground/60">–</span>
                      <div>
                        <span className="font-medium text-foreground">Sending email isn&apos;t asked for now</span>
                        <p className="text-foreground/60">Only when you send your first deletion request, and then only the requests you approve.</p>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div>
                    <p className="mb-2 text-sm font-medium text-foreground">Add another inbox</p>
                    <div className="flex flex-wrap gap-2">
                      <a href={connectInboxUrl("gmail")} onClick={onStartConnectAction}>
                        <Button size="sm" variant="outline" disabled={isConnecting} className="inline-flex items-center gap-1.5 border-foreground/20 text-xs">
                          <GmailLogo className="h-3.5 w-3.5" />
                          {isConnecting ? "Connecting..." : "Add Gmail"}
                        </Button>
                      </a>
                      <a href={connectInboxUrl("outlook")} onClick={onStartConnectAction}>
                        <Button size="sm" variant="outline" disabled={isConnecting} className="inline-flex items-center gap-1.5 border-foreground/20 text-xs">
                          <OutLookLogo className="h-3.5 w-3.5" />
                          {isConnecting ? "Connecting..." : "Add Outlook"}
                        </Button>
                      </a>
                    </div>
                  </div>
                  
                  {/* Reconnect existing accounts */}
                  {(gmailAccounts.length > 0 || microsoftAccounts.length > 0) && (
                    <div className="pt-3 border-t border-foreground/10">
                      <p className="text-xs font-medium text-foreground/60 mb-2 flex items-center gap-1.5">
                        <RefreshCw className="h-3 w-3" />
                        Reconnect an inbox that stopped working
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {gmailAccounts.map(acc => (
                          <a key={acc.id} href={connectInboxUrl("gmail")} onClick={onStartConnectAction}>
                            <Button size="sm" variant="ghost" disabled={isConnecting} className="h-8 text-xs text-foreground/60 hover:text-foreground hover:bg-foreground/10 gap-1">
                              <RefreshCw className="h-3 w-3" />
                              <span className="max-w-[240px] truncate">{acc.gmail_address}</span>
                            </Button>
                          </a>
                        ))}
                        {microsoftAccounts.map(acc => (
                          <a key={acc.id} href={connectInboxUrl("outlook")} onClick={onStartConnectAction}>
                            <Button size="sm" variant="ghost" disabled={isConnecting} className="h-8 text-xs text-foreground/60 hover:text-foreground hover:bg-foreground/10 gap-1">
                              <RefreshCw className="h-3 w-3" />
                              <span className="max-w-[240px] truncate">{acc.outlook_address}</span>
                            </Button>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button variant="ghost" size="sm" onClick={() => onOpenChangeAction(false)} className="w-full sm:w-auto">
            {isInProgress ? "Close" : "Cancel"}
          </Button>

          {!isInProgress && (
            <>
              {connectedEmail ? (
                <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
                  {onScanAllAction && inboxCount > 1 && (
                    <Button size="sm" variant="outline" onClick={onScanAllAction} className="w-full sm:w-auto">
                      Scan all {inboxCount} inboxes
                    </Button>
                  )}
                  <Button size="sm" onClick={onSweepAction} disabled={!selectedEmail} className="w-full sm:w-auto min-w-[140px]">
                    Start scan
                  </Button>
                </div>
              ) : (
                <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
                  <a href={connectInboxUrl("gmail")} onClick={onStartConnectAction}>
                    <Button size="sm" disabled={isConnecting} className="w-full sm:w-auto min-w-[130px] inline-flex items-center gap-1.5">
                      {isConnecting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Connecting…
                        </>
                      ) : (
                        <>
                          <GmailLogo className="h-3.5 w-3.5" />
                          Connect Gmail
                        </>
                      )}
                    </Button>
                  </a>
                  <a href={connectInboxUrl("outlook")} onClick={onStartConnectAction}>
                    <Button size="sm" disabled={isConnecting} className="w-full sm:w-auto min-w-[130px] inline-flex items-center gap-1.5">
                      {isConnecting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Connecting…
                        </>
                      ) : (
                        <>
                          <OutLookLogo className="h-3.5 w-3.5" />
                          Connect Outlook
                        </>
                      )}
                    </Button>
                  </a>
                </div>
              )}
            </>
          )}

          {isInProgress && (
            <Button size="sm" variant="outline" onClick={onCancelAction} disabled={isCancelling || latestSweep?.status === "cancelled"} className="w-full sm:w-auto">
              {latestSweep?.status === "cancelled" ? "Stopping…" : "Cancel scan"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

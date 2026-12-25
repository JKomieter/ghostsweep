"use client";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { connectInboxUrl } from "@/lib/connect-inbox";
import AccountSelect from "./account_select";
import { Loader2, Clock, RefreshCw } from "lucide-react";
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
            {isInProgress ? "Scan in progress" : "Run a GhostSweep"}
          </DialogTitle>
          <DialogDescription className="text-xs text-foreground/60 md:text-sm">
            {isInProgress ? (
              <span>
                Your sweep is currently {" "}
                <span className="font-medium text-cyan-700 dark:text-cyan-300">{latestSweep?.status}</span>. Please wait for it to complete.
              </span>
            ) : (
              <>
                We&apos;ll scan your inbox for sign-up, receipt and security emails to detect services and known breaches. We never change your email or keep full messages.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-3 space-y-3 text-xs md:text-sm">
          {!isInProgress && connectedEmail && (
            <div className="space-y-2">
              <label className="text-xs font-medium text-foreground/80">Select account to scan:</label>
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
            <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-3 space-y-2">
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-cyan-700 dark:text-cyan-300" />
                <span className="font-medium text-cyan-800 dark:text-foreground">{latestSweep?.phaseLabel ?? "Running GhostSweep…"}</span>
              </div>
              <p className="text-[11px] text-cyan-800/80 dark:text-cyan-200/80">
                {latestSweep?.phaseStep && latestSweep?.phaseCount
                  ? `Phase ${latestSweep?.phaseStep} of ${latestSweep?.phaseCount}.`
                  : "Processing your inbox in multiple phases."}{" "}
                This usually takes a few minutes.
              </p>
              {typeof latestSweep?.messagesProcessed === "number" && (
                <p className="text-[11px] text-cyan-800/80 dark:text-cyan-200/80">
                  Messages processed: <span className="font-semibold">{latestSweep.messagesProcessed.toLocaleString()}</span>
                </p>
              )}
              {typeof latestSweep?.progress === "number" && (
                <div className="mt-1">
                  <div className="h-1.5 bg-cyan-900/50 rounded-full overflow-hidden">
                    <div className="h-full bg-primary transition-all duration-300" style={{ width: `${latestSweep.progress}%` }} />
                  </div>
                  <p className="mt-1 text-[11px] text-cyan-800 dark:text-cyan-200">{latestSweep.progress}% complete</p>
                </div>
              )}
              {getElapsedMinutesAction() > 0 && (
                <p className="text-[11px] text-cyan-800/70 dark:text-cyan-200/70">
                  Running for {getElapsedMinutesAction()} minute{getElapsedMinutesAction() !== 1 ? "s" : ""}
                </p>
              )}
            </div>
          ) : connectedEmail ? (
            <>
              {selectedEmail && selectedProvider && (
                <p className="text-foreground/60 flex items-center gap-2">
                  {selectedProvider === "gmail" ? (
                    <GmailLogo className="h-3.5 w-3.5" />
                  ) : (
                    <OutLookLogo className="h-3.5 w-3.5" />
                  )}
                  <span>Will scan</span>
                  <span className="font-medium text-foreground truncate max-w-[200px] sm:max-w-[260px]">{selectedEmail}</span>
                </p>
              )}
              <p className="text-foreground/50">The scan runs in the background and typically takes 10-20 minutes. You&apos;ll be notified when it completes.</p>
              
              {/* Scan Depth Indicator - Value Discovery */}
              <div className={`rounded-lg border p-3 ${planIsFree ? 'border-foreground/10 bg-foreground/5' : 'border-emerald-500/30 bg-emerald-500/10'}`}>
                <div className="flex items-center gap-2 mb-2">
                  <Clock className={`h-4 w-4 ${planIsFree ? 'text-foreground/50' : 'text-emerald-600 dark:text-emerald-400'}`} />
                  <span className={`text-xs font-medium ${planIsFree ? 'text-foreground/50' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    Value Discovery Depth
                  </span>
                </div>
                {planIsFree ? (
                  <div className="space-y-2">
                    <p className="text-sm text-foreground/70">
                      <span className="font-medium text-foreground">Quick Scan:</span> Last 2 years of subscriptions & trials
                    </p>
                    <div className="flex items-center gap-2 pt-1 border-t border-foreground/10">
                      <UpgradeTrigger
 reason="generic"
                        className="text-xs text-amber-700 dark:text-amber-300 hover:text-amber-800 dark:hover:text-amber-200 underline underline-offset-2 transition-colors"
                      >
                        Upgrade to Pro for{" "}
                        <span className="font-semibold">5 years</span> of value recovery →
                      </UpgradeTrigger>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-foreground/80">
                    <span className="font-medium text-emerald-700 dark:text-emerald-300">Deep Audit:</span> 5 years of subscriptions, trials & hidden charges
                  </p>
                )}
              </div>
              
              {planIsFree && (
                <p className="text-xs text-yellow-800/80 dark:text-yellow-200/80 border-l-2 border-yellow-500/30 pl-3">Free plan: up to {FREE_ACCOUNT_PREVIEW} accounts shown.</p>
              )}

              {/* Buster credits remaining */}
              {!planIsFree && scanCreditsRemaining !== undefined && (
                <div className={`rounded-lg border p-3 flex items-center gap-3 ${
                  scanCreditsRemaining <= 1
                    ? "border-orange-500/30 bg-orange-500/10"
                    : "border-amber-500/30 bg-amber-500/10"
                }`}>
                  <div className="flex gap-1">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className={`h-2.5 w-2.5 rounded-full ${
                          i <= scanCreditsRemaining
                            ? scanCreditsRemaining <= 1 ? "bg-orange-400" : "bg-amber-400"
                            : "bg-foreground/15"
                        }`}
                      />
                    ))}
                  </div>
                  <p className={`text-xs font-medium ${
                    scanCreditsRemaining <= 1 ? "text-orange-700 dark:text-orange-300" : "text-amber-700 dark:text-amber-300"
                  }`}>
                    {scanCreditsLabel(scanCreditsRemaining)} remaining
                    {scanCreditsRemaining === 1 && " — last one!"}
                  </p>
                </div>
              )}
            </>
          ) : (
            <>
              <p className="text-yellow-800 dark:text-yellow-200">You haven&apos;t connected an email account yet.</p>
              <p className="text-foreground/50">Connect Gmail or Outlook so GhostSweep can find the accounts in your inbox.</p>
            </>
          )}

          {!isInProgress && (
            <div className="space-y-2 rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-3">
              {!connectedEmail ? (
                <>
                  <p className="font-medium text-cyan-700 dark:text-cyan-300">What connecting allows:</p>
                  <div className="space-y-2 text-[11px] text-foreground/70">
                    <div className="flex gap-2">
                      <span className="text-emerald-600 dark:text-emerald-400">✓</span>
                      <div>
                        <span className="font-medium text-foreground">Read your email</span>
                        <p className="text-foreground/60">To find your accounts, subscriptions, gift cards and security alerts. We keep what we find, not your messages.</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <span className="text-emerald-600 dark:text-emerald-400">✓</span>
                      <div>
                        <span className="font-medium text-foreground">See your email address</span>
                        <p className="text-foreground/60">To know which inbox is connected and check it against known breaches.</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <span className="text-foreground/50">–</span>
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
                    <p className="text-xs font-medium text-cyan-700 dark:text-cyan-300 mb-2">Connect more accounts:</p>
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
                      <p className="text-xs font-medium text-foreground/50 mb-2 flex items-center gap-1.5">
                        <RefreshCw className="h-3 w-3" />
                        Reconnect an account (if token expired):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {gmailAccounts.map(acc => (
                          <a key={acc.id} href={connectInboxUrl("gmail")} onClick={onStartConnectAction}>
                            <Button size="sm" variant="ghost" disabled={isConnecting} className="h-7 text-[10px] text-foreground/60 hover:text-foreground hover:bg-foreground/10 gap-1">
                              <RefreshCw className="h-3 w-3" />
                              {acc.gmail_address.split('@')[0]}@...
                            </Button>
                          </a>
                        ))}
                        {microsoftAccounts.map(acc => (
                          <a key={acc.id} href={connectInboxUrl("outlook")} onClick={onStartConnectAction}>
                            <Button size="sm" variant="ghost" disabled={isConnecting} className="h-7 text-[10px] text-foreground/60 hover:text-foreground hover:bg-foreground/10 gap-1">
                              <RefreshCw className="h-3 w-3" />
                              {acc.outlook_address.split('@')[0]}@...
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
                    <Button size="sm" disabled={isConnecting} className="w-full sm:w-auto min-w-[130px] bg-red-600 hover:bg-red-700 text-white inline-flex items-center gap-1.5">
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
                    <Button size="sm" disabled={isConnecting} className="w-full sm:w-auto min-w-[130px] bg-primary hover:bg-primary/90 text-primary-foreground inline-flex items-center gap-1.5">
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
            <Button size="sm" variant="destructive" onClick={onCancelAction} disabled={isCancelling || latestSweep?.status === "cancelled"} className="w-full sm:w-auto">
              {latestSweep?.status === "cancelled" ? "Stopping…" : "Cancel scan"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

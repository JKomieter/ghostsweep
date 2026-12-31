// app/help/page.tsx
import Link from "next/link"
import { ShieldCheck, Mail, HelpCircle, AlertTriangle, Lock } from "lucide-react"
import { BUSTER_DELETION_REQUESTS, BUSTER_SCAN_CREDITS, FREE_ACCOUNT_PREVIEW, FREE_DELETION_REQUESTS_PER_MONTH, PAID_PLANS, scanCreditsLabel } from "@/lib/plans"

export default function HelpPage() {
    return (
        <main className="min-h-screen bg-background text-foreground">
            <div className="mx-auto max-w-4xl px-4 py-10 space-y-10">
                {/* Header */}
                <header className="space-y-2">
                    <p className="text-xs font-normal uppercase tracking-widest text-foreground/60">
                        Help Center
                    </p>
                    <h1 className="text-2xl font-normal tracking-tight text-foreground">
                        Need help with GhostSweep?
                    </h1>
                    <p className="max-w-2xl text-sm text-foreground/60">
                        Here you&apos;ll find answers to the most common questions about sweeps, your
                        data, privacy, and subscriptions. If you&apos;re still stuck, you can always
                        contact support.
                    </p>
                </header>

                {/* Quick links */}
                <section className="grid gap-4 md:grid-cols-3 text-sm">
                    <Link
                        href="#getting-started"
                        className="rounded-lg border border-foreground/5 bg-foreground/2 p-4 hover:border-foreground/10 hover:bg-foreground/3 transition"
                    >
                        <p className="text-xs font-normal text-foreground">
                            Getting started
                        </p>
                        <p className="mt-1 text-xs text-foreground/60">
                            Learn how GhostSweep works and what a sweep does.
                        </p>
                    </Link>
                    <Link
                        href="#privacy-security"
                        className="rounded-lg border border-foreground/5 bg-foreground/2 p-4 hover:border-foreground/10 hover:bg-foreground/3 transition"
                    >
                        <p className="text-xs font-normal text-foreground">
                            Privacy & security
                        </p>
                        <p className="mt-1 text-xs text-foreground/60">
                            Understand what we access, store, and how you stay in control.
                        </p>
                    </Link>
                    <Link
                        href="#billing"
                        className="rounded-lg border border-foreground/5 bg-foreground/2 p-4 hover:border-foreground/10 hover:bg-foreground/3 transition"
                    >
                        <p className="text-xs font-normal text-foreground">
                            Billing & plans
                        </p>
                        <p className="mt-1 text-xs text-foreground/60">
                            Free vs Pro, upgrading, and managing your subscription.
                        </p>
                    </Link>
                </section>

                {/* Getting started */}
                <section id="getting-started" className="space-y-4">
                    <div className="flex items-center gap-2">
                        <HelpCircle className="h-4 w-4 text-foreground" />
                        <h2 className="text-lg font-normal tracking-tight text-foreground">
                            Getting started
                        </h2>
                    </div>
                    <div className="space-y-3 rounded-lg border border-foreground/5 bg-foreground/2 p-5 text-sm">
                        <div>
                            <p className="text-xs font-medium text-muted-foreground">
                                What does GhostSweep do?
                            </p>
                            <p className="mt-1 text-sm text-muted-foreground">
                                GhostSweep scans your inbox to identify services, accounts, and
                                companies that hold your data. It highlights
                                active services, suspected accounts, and known breaches so you can
                                decide what to keep, secure, or close. When a company takes deletion
                                requests by email, GhostSweep can send one from your own Gmail or
                                Outlook once you approve it, and track the reply.
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-medium text-muted-foreground">
                                Some of my accounts are missing. Can I add them?
                            </p>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Yes. A sweep only finds accounts that have emailed you, so accounts
                                you saved in a password manager may be missing. On the Accounts page,
                                choose <span className="text-foreground">Import from password manager</span> and
                                pick your export from Bitwarden, Vaultwarden, 1Password, LastPass,
                                Chrome, Edge, Firefox or Safari (the dialog shows where to find it).
                                Your browser reads the file: only each login&apos;s website and, if
                                the username is an email address, that address are sent to GhostSweep.
                                Passwords and notes never leave your device. Delete the export file
                                once you&apos;re done, since it holds your passwords.
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-medium text-muted-foreground">
                                Why do I need to connect my email account?
                            </p>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Your inbox is a complete history of sign-ups, receipts, and security
                                emails. By connecting Gmail or Outlook, GhostSweep can build a map of
                                where your data lives. It never moves, changes, or deletes your emails,
                                and it only sends an email when you approve a deletion request.
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-medium text-muted-foreground">
                                What does a sweep actually look at?
                            </p>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Sweeps mostly use the sender, subject line, and date to detect services
                                and categorize them. To find newsletters, gift cards, and subscriptions,
                                they also read some message bodies, in memory. We keep what we find (like
                                services, subjects, and gift card codes), never full emails.
                            </p>
                        </div>
                    </div>
                </section>

                {/* Privacy & Security */}
                <section id="privacy-security" className="space-y-4">
                    <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-foreground" />
                        <h2 className="text-lg font-normal tracking-tight text-foreground">
                            Privacy & security
                        </h2>
                    </div>
                    <div className="space-y-3 rounded-lg border border-foreground/5 bg-foreground/2 p-5 text-sm">
                        <div>
                            <p className="text-xs font-normal text-foreground">
                                Do you read the content of my emails?
                            </p>
                            <p className="mt-1 text-sm text-foreground/60">
                                Partly. Accounts are found from the sender, subject line, and date.
                                To find gift cards, rewards, coupons, subscriptions, and newsletters,
                                we also read the text of those emails, in memory, and keep only what
                                we pull out (like a gift card code and balance, or a subscription&apos;s
                                amount and renewal date). We never store full emails.
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-normal text-foreground">
                                What permissions do you request from Google and Microsoft?
                            </p>
                            <p className="mt-1 text-sm text-foreground/60">
                                We use Google&apos;s and Microsoft&apos;s official sign-in (OAuth).
                                For Gmail, we ask to read your email and to send email, plus your
                                email address. Sending is only used for deletion requests you approve,
                                and they go from your own address. For Outlook, we ask to read your
                                email, plus your email address and name. Permission to send is asked
                                for separately, only if you choose to send deletion requests from
                                Outlook. GhostSweep can&apos;t move, change, or delete emails in your
                                inbox.
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-normal text-foreground">
                                What do you store, and can I delete it?
                            </p>
                            <p className="mt-1 text-sm text-foreground/60">
                                We store a summary of detected services, breaches linked to your
                                email, what we found of value (codes, balances, amounts), the deletion
                                requests you send, accounts you import (website and email address
                                only), and basic scan history. You can delete your sweep data at any
                                time from within the app. If you disconnect your email account, we also recommend
                                deleting your sweep history for maximum privacy.
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-normal text-foreground">
                                How are tokens and credentials handled?
                            </p>
                            <p className="mt-1 text-sm text-foreground/60">
                                OAuth tokens are stored encrypted and are only used to run sweeps you
                                request, send deletion requests you approve, and check for the
                                company&apos;s reply. You can revoke access at any time from your
                                Google or Microsoft account security settings or within GhostSweep
                                by disconnecting your account.
                            </p>
                        </div>
                    </div>
                </section>

                {/* Account & billing */}
                <section id="billing" className="space-y-4">
                    <div className="flex items-center gap-2">
                        <Lock className="h-4 w-4 text-foreground" />
                        <h2 className="text-lg font-normal tracking-tight text-foreground">
                            Account, plans & billing
                        </h2>
                    </div>
                    <div className="space-y-3 rounded-lg border border-foreground/5 bg-foreground/2 p-5 text-sm">
                        <div>
                            <p className="text-xs font-normal text-foreground">
                                What plans are there?
                            </p>
                            <p className="mt-1 text-sm text-foreground/60">
                                Free shows your breach summary and a preview of {FREE_ACCOUNT_PREVIEW} ghost
                                accounts. The {PAID_PLANS.buster.name} ({PAID_PLANS.buster.price}, one-time)
                                unlocks everything for a one-off cleanup and includes{" "}
                                {scanCreditsLabel(BUSTER_SCAN_CREDITS)}. {PAID_PLANS.pro.name} ({PAID_PLANS.pro.price}
                                {PAID_PLANS.pro.period}) and {PAID_PLANS.sentinel.name} ({PAID_PLANS.sentinel.price}
                                {PAID_PLANS.sentinel.period}) add unlimited scans and ongoing monitoring. Email deletion requests: Free
                                includes {FREE_DELETION_REQUESTS_PER_MONTH} a month and the {PAID_PLANS.buster.name}{" "}
                                {BUSTER_DELETION_REQUESTS}; Pro is unlimited, follows up automatically when a company
                                goes quiet, and adds a PDF deletion report and a monthly ghost report.
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-normal text-foreground">
                                How do I upgrade or cancel?
                            </p>
                            <p className="mt-1 text-sm text-foreground/60">
                                You can upgrade or manage your existing subscription from the
                                Billing page inside the app. Billing is handled
                                securely via Stripe, and you can cancel anytime from the customer
                                portal.
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-normal text-foreground">
                                What happens to my data if I cancel?
                            </p>
                            <p className="mt-1 text-sm text-foreground/60">
                                Cancelling {PAID_PLANS.pro.name} or {PAID_PLANS.sentinel.name} stops future billing but doesn&apos;t automatically
                                delete your sweep history. You can manually delete sweep data and, if
                                you wish, delete your entire account from the Privacy Tools section.
                            </p>
                        </div>
                    </div>
                </section>

                {/* Troubleshooting */}
                <section id="troubleshooting" className="space-y-4">
                    <div className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-foreground" />
                        <h2 className="text-lg font-normal tracking-tight text-foreground">
                            Troubleshooting
                        </h2>
                    </div>
                    <div className="space-y-3 rounded-lg border border-foreground/5 bg-foreground/2 p-5 text-sm">
                        <div>
                            <p className="text-xs font-normal text-foreground">
                                My sweep shows no services. Is that normal?
                            </p>
                            <p className="mt-1 text-sm text-foreground/60">
                                If you recently created your email, or if you rarely sign up for new
                                services, it&apos;s possible that there&apos;s very little to detect.
                                If you think something&apos;s off, try running another sweep or
                                reconnecting your email account.
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-normal text-foreground">
                                I disconnected my email account, but sweep data is still visible.
                            </p>
                            <p className="mt-1 text-sm text-foreground/60">
                                Disconnecting removes future access, but doesn&apos;t
                                automatically delete past sweep summaries. You can remove all saved
                                sweep data from the Privacy Tools section inside the app.
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-normal text-foreground">
                                I think a service was detected incorrectly.
                            </p>
                            <p className="mt-1 text-sm text-foreground/60">
                                Misclassifications can happen if different services share domains
                                or email templates. You can report incorrect detections directly from
                                the dashboard or from the{" "}
                                <Link href="/support/report" className="text-foreground hover:underline font-normal">
                                    Report an issue
                                </Link>{" "}
                                page.
                            </p>
                        </div>
                    </div>
                </section>

                {/* Contact support */}
                <section className="space-y-3 rounded-lg border border-foreground/5 bg-foreground/2 p-5 text-sm">
                    <div className="flex items-center gap-2">
                        <Mail className="h-4 w-4 text-foreground" />
                        <h2 className="text-base font-normal tracking-tight text-foreground">
                            Still need help?
                        </h2>
                    </div>
                    <p className="text-sm text-foreground/60">
                        If you couldn&apos;t find what you&apos;re looking for, you can contact
                        support or report a specific issue. We&apos;ll do our best to respond as
                        quickly as possible.
                    </p>
                    <div className="flex flex-wrap gap-3">
                        <a
                            href="mailto:support@ghostsweep.com?subject=GhostSweep%20Support"
                            className="inline-flex items-center gap-2 rounded-md border border-foreground/5 bg-foreground/2 px-4 py-1.5 text-xs font-normal hover:bg-foreground/3 hover:border-foreground/10 transition text-foreground"
                        >
                            Contact support
                        </a>
                        <Link
                            href="/support/report"
                            className="inline-flex items-center gap-2 rounded-md bg-foreground text-background px-4 py-1.5 text-xs font-normal shadow-sm hover:bg-foreground/90 transition"
                        >
                            Report an issue
                        </Link>
                    </div>
                </section>
            </div>
        </main>
    )
}
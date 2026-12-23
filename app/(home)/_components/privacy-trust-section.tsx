"use client";

import { ChevronDown, Lock, Eye, Shield } from "lucide-react";
import { useState } from "react";

const TRUST_ITEMS = [
  {
    id: "privilege",
    icon: Eye,
    title: "Transient scanning, zero storage",
    description: "We read emails to find value, but we never store the body content.",
    details:
      "We scan the body of your emails transiently to identify gift cards, subscriptions, and receipts. Once the value is extracted, the raw email content is discarded immediately. We never store your personal letters or attachments.",
  },
  {
    id: "processing",
    icon: Shield,
    title: "Local processing and hashing",
    description:
      "Account mapping is performed using hashed identifiers; your raw data never touches our permanent logs.",
    details:
      "We use cryptographic hashing to create a fingerprint of your data. Even if someone breached our servers, they'd find incomprehensible hash values, not your actual account details. Your raw email data is processed in-memory and discarded immediately, never stored permanently.",
  },
  {
    id: "oauth",
    icon: Lock,
    title: "OAuth 2.0 security",
    description: "We never see or store your Google/Microsoft password.",
    details:
      "We use OAuth 2.0, the industry-standard protocol. You authenticate directly with Google or Microsoft, and they issue us a temporary, limited-scope token. You can revoke this token anytime from your account settings.",
  },
];

const PROMISES = [
  {
    title: "No selling",
    body: "We don't sell your data, run ads, or track you across other websites. Your privacy is the product, not the price.",
  },
  {
    title: "Revoke anytime",
    body: "Disconnect Gmail or Outlook from GhostSweep settings anytime. We lose access immediately.",
  },
  {
    title: "Encrypted",
    body: "Data in transit and at rest uses AES-256 encryption. Even our team can't decrypt your account mappings.",
  },
  {
    title: "GDPR ready",
    body: "Full compliance with GDPR, CCPA, and other data protection laws. You own your data.",
  },
];

export function PrivacyTrustSection() {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <section className="space-y-10">
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">
          How GhostSweep treats your data
        </p>
        <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Privacy, explained simply
        </h2>
        <p className="mx-auto max-w-xl text-base leading-relaxed text-foreground/60">
          A clear overview of what GhostSweep can see, what it can&apos;t, and how we handle your data.
        </p>
      </div>

      {/* Explainers */}
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        {TRUST_ITEMS.map((item) => {
          const Icon = item.icon;
          const isOpen = openId === item.id;
          const panelId = `trust-${item.id}`;

          return (
            <li key={item.id}>
              <h3>
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  className="flex w-full items-start gap-4 px-5 py-5 text-left transition-colors hover:bg-foreground/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-primary">
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-foreground">{item.title}</span>
                    <span className="mt-1 block text-sm leading-relaxed text-foreground/60">{item.description}</span>
                  </span>
                  <ChevronDown
                    className={`mt-1 h-4 w-4 shrink-0 text-foreground/40 transition-transform ${isOpen ? "rotate-180" : ""}`}
                    aria-hidden
                  />
                </button>
              </h3>

              <div id={panelId} hidden={!isOpen} className="px-5 pb-5 pl-[4.25rem] text-sm leading-relaxed text-foreground/60 sm:px-6 sm:pl-[4.75rem]">
                {item.details}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Promises */}
      <dl className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2">
        {PROMISES.map((p) => (
          <div key={p.title} className="space-y-1.5 bg-card p-6">
            <dt className="text-[15px] font-semibold text-foreground">{p.title}</dt>
            <dd className="text-sm leading-relaxed text-foreground/60">{p.body}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

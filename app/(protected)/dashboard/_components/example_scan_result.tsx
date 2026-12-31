"use client";

import ServiceLogo from "@/components/service-logo";
import { Panel, Pill } from "@/components/app/surface";
import { FREE_ACCOUNT_PREVIEW } from "@/lib/plans";
import { useSignupCheck } from "./use_signup_check";

// Made-up results, always labelled as an example. The same sample inbox as the homepage demo (product-demo.tsx).
const TOTALS = [
    { label: "Accounts found", value: 134 },
    { label: "In a known breach", value: 12 },
    { label: "Unused for a year", value: 41 },
];
const ACCOUNTS = [
    { name: "MyFitnessPal", domain: "myfitnesspal.com", lastSeen: "Last email 6 years ago", breached: true },
    { name: "Dropbox", domain: "dropbox.com", lastSeen: "Last email 3 years ago", breached: true },
    { name: "Groupon", domain: "groupon.com", lastSeen: "Last email 5 years ago", breached: false },
    { name: "Quizlet", domain: "quizlet.com", lastSeen: "Last email 8 years ago", breached: false },
];

/** What a scan gives you, for people deciding whether to connect their inbox. Hidden once one is connected. */
export default function ExampleScanResult() {
    const { data } = useSignupCheck();
    if (!data || data.connected) return null;

    return (
        <Panel
            flush
            title="What a scan shows you"
            description="These aren't your results. Yours appear here after your first scan."
            action={<Pill>Example</Pill>}
        >
            <dl className="grid grid-cols-3 gap-px border-b border-border bg-border">
                {TOTALS.map((t) => (
                    <div key={t.label} className="flex flex-col-reverse justify-end gap-1 bg-card px-4 py-4 sm:px-6">
                        <dt className="text-xs text-foreground/60">{t.label}</dt>
                        <dd className="text-2xl font-semibold tabular-nums tracking-tight text-foreground/75">{t.value}</dd>
                    </div>
                ))}
            </dl>
            <ul className="divide-y divide-border">
                {ACCOUNTS.map((a) => (
                    <li key={a.domain} className="flex items-center gap-4 px-5 py-3 sm:px-6">
                        <span className="h-8 w-8 shrink-0 overflow-hidden rounded-lg border border-border bg-white p-1 dark:bg-foreground/90">
                            <ServiceLogo domain={a.domain} name={a.name} fallbackClassName="text-foreground/60 dark:text-background/70" />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-foreground">{a.name}</span>
                            <span className="block text-xs text-foreground/60">{a.lastSeen}</span>
                        </span>
                        {a.breached && <Pill tone="danger">Breached</Pill>}
                    </li>
                ))}
            </ul>
            <p className="border-t border-border px-5 py-3 text-xs text-foreground/60 sm:px-6">
                The free plan includes one scan a month and shows {FREE_ACCOUNT_PREVIEW} of the accounts it finds.
            </p>
        </Panel>
    );
}

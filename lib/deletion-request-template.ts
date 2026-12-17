// Deletion request emails: the first request and the follow-up. Edit the wording here: this is the one
// place for it. The legal wording is fixed text chosen by the user's country (and US state), never
// generated, so every request cites the right law correctly. Each email names only the address on the
// account, which is all a company needs to find it. Safe to import from client components.

export type Jurisdiction = "gdpr" | "uk_gdpr" | "ccpa" | "canada" | "brazil" | "india" | "general";

const EEA = [
    "Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Finland",
    "France", "Germany", "Greece", "Hungary", "Iceland", "Ireland", "Italy", "Latvia", "Liechtenstein",
    "Lithuania", "Luxembourg", "Malta", "Netherlands", "Norway", "Poland", "Portugal", "Romania",
    "Slovakia", "Slovenia", "Spain", "Sweden",
];

const OTHER_COUNTRIES = [
    "Argentina", "Australia", "Brazil", "Canada", "Chile", "China", "Colombia", "Egypt", "Ghana",
    "Hong Kong", "India", "Indonesia", "Israel", "Japan", "Kenya", "Malaysia", "Mexico", "Morocco",
    "New Zealand", "Nigeria", "Pakistan", "Peru", "Philippines", "Saudi Arabia", "Singapore",
    "South Africa", "South Korea", "Switzerland", "Taiwan", "Thailand", "Turkey", "Ukraine",
    "United Arab Emirates", "United Kingdom", "United States", "Vietnam",
];

/** Countries offered in the deletion profile form, alphabetical, with "Other" last. */
export const COUNTRIES: string[] = [...EEA, ...OTHER_COUNTRIES].sort((a, b) => a.localeCompare(b)).concat("Other");

/** US states (and DC), asked only when the country is the United States. */
export const US_STATES: string[] = [
    "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware",
    "District of Columbia", "Florida", "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas",
    "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota", "Mississippi",
    "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey", "New Mexico", "New York",
    "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island",
    "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington",
    "West Virginia", "Wisconsin", "Wyoming",
];

/** Which template a user gets. No country set means the general template. */
export function jurisdictionFor(country: string | null | undefined, region?: string | null): Jurisdiction {
    if (!country) return "general";
    if (EEA.includes(country)) return "gdpr";
    switch (country) {
        case "United Kingdom":
            return "uk_gdpr";
        case "United States":
            return region === "California" ? "ccpa" : "general";
        case "Canada":
            return "canada";
        case "Brazil":
            return "brazil";
        case "India":
            return "india";
        default:
            return "general";
    }
}

/** Short name of the law, for the preview ("Your request cites: GDPR"). */
export const JURISDICTION_LABEL: Record<Jurisdiction, string> = {
    gdpr: "GDPR (Article 17)",
    uk_gdpr: "UK GDPR (Article 17)",
    ccpa: "CCPA/CPRA (California)",
    canada: "PIPEDA (Canada)",
    brazil: "LGPD (Brazil)",
    india: "DPDP Act (India)",
    general: "General request",
};

const LEGAL_BASIS: Record<Jurisdiction, string | null> = {
    gdpr:
        "I am making this request under Article 17 of the General Data Protection Regulation (GDPR), the right to erasure. " +
        "Under Article 12(3) GDPR, please respond without undue delay and within one month of receiving this request.",
    uk_gdpr:
        "I am making this request under Article 17 of the UK GDPR, the right to erasure. " +
        "Under Article 12(3) of the UK GDPR, please respond without undue delay and within one month of receiving this request.",
    ccpa:
        "I am making this request under the California Consumer Privacy Act, as amended by the California Privacy Rights Act " +
        "(Cal. Civ. Code § 1798.105), which gives me the right to have my personal information deleted. " +
        "Under Cal. Civ. Code § 1798.130, please respond within 45 days of receiving this request.",
    canada:
        "Under the Personal Information Protection and Electronic Documents Act (PIPEDA), I withdraw my consent to the " +
        "collection, use and disclosure of my personal information. Personal information that is no longer required " +
        "for an identified purpose should be destroyed, erased or made anonymous (PIPEDA Principle 4.5.3).",
    brazil:
        "I am making this request under Article 18 of Brazil's General Personal Data Protection Law " +
        "(LGPD, Law No. 13,709/2018), which gives me the right to have my personal data deleted.",
    india:
        "I am making this request under Section 12 of India's Digital Personal Data Protection Act, 2023, " +
        "which gives me the right to have my personal data erased.",
    // The general template asks politely and claims no particular law
    general: null,
};

// ─── Legal deadlines ───────────────────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days to wait for an answer when the law sets no deadline, before we suggest a follow-up. */
export const DEFAULT_FOLLOW_UP_DAYS = 30;

/** One calendar month later, clamped to the month's last day (31 Jan -> 28/29 Feb). UTC. */
function addOneMonth(d: Date): Date {
    const year = d.getUTCFullYear() + (d.getUTCMonth() === 11 ? 1 : 0);
    const month = (d.getUTCMonth() + 1) % 12;
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(d.getUTCDate(), lastDay), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
}

/** When the law says the company must answer by, or null where it sets no deadline for deletion. */
export function legalDueDate(jurisdiction: Jurisdiction, sentAt: Date): Date | null {
    switch (jurisdiction) {
        case "gdpr":
        case "uk_gdpr":
            return addOneMonth(sentAt); // Article 12(3): one month
        case "ccpa":
            return new Date(sentAt.getTime() + 45 * DAY_MS); // § 1798.130: 45 days
        default:
            return null;
    }
}

/** When to remind the user and offer the follow-up: the legal deadline, or 30 days without one. */
export function followUpDueDate(sentAt: Date, legalDueAt: Date | null): Date {
    return legalDueAt ?? new Date(sentAt.getTime() + DEFAULT_FOLLOW_UP_DAYS * DAY_MS);
}

/** "17 December 2026": the same in every template, whatever the reader's locale. */
export function formatLetterDate(d: Date): string {
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

// ─── Templates ─────────────────────────────────────────────────

export type DeletionEmailInput = {
    serviceName: string;
    /** The address the account is registered to: the only identifier the email includes. */
    accountEmail: string | null;
    /** Used only to sign the email. */
    fullName: string | null;
    country: string | null;
    region?: string | null;
};

export type DeletionEmail = { subject: string; body: string; jurisdiction: Jurisdiction; templateKey: string };

export function buildDeletionEmail({ serviceName, accountEmail, fullName, country, region }: DeletionEmailInput): DeletionEmail {
    const jurisdiction = jurisdictionFor(country, region);
    const name = fullName?.trim() || null;
    const legal = LEGAL_BASIS[jurisdiction];

    const subject = `Request to delete my ${serviceName} account and personal data`;
    const body = [
        `Hello ${serviceName} team,`,
        "",
        `I am writing to request that you delete my ${serviceName} account and all personal data you hold about me.`,
        ...(accountEmail ? ["", `The email address on the account is: ${accountEmail}`] : []),
        ...(legal ? ["", legal] : []),
        "",
        "Please:",
        "- Delete my account and all personal data associated with it, including copies held by any processors or third parties you have shared it with",
        "- Confirm in writing once the deletion is complete",
        "- If you need to verify my identity, reply to this email and tell me what you need",
        "",
        "Thank you,",
        ...(name ? [name] : []),
    ].join("\n");

    return { subject, body, jurisdiction, templateKey: `initial:${jurisdiction}` };
}

export type FollowUpEmailInput = DeletionEmailInput & {
    /** When the original request went out. */
    sentAt: Date;
    /** The legal deadline recorded when it was sent, if any. */
    legalDueAt: Date | null;
    /** The jurisdiction recorded on the request; falls back to the user's current country. */
    jurisdiction?: Jurisdiction | null;
    now?: Date;
};

const DEADLINE_LAW: Partial<Record<Jurisdiction, string>> = {
    gdpr: "Article 12(3) of the GDPR",
    uk_gdpr: "Article 12(3) of the UK GDPR",
    ccpa: "the CCPA (Cal. Civ. Code § 1798.130)",
};

/** The follow-up body. It goes in the original thread, so the subject comes from that thread. */
export function buildFollowUpEmail(input: FollowUpEmailInput): { body: string; templateKey: string } {
    const { serviceName, accountEmail, fullName, sentAt, legalDueAt, now = new Date() } = input;
    const jurisdiction = input.jurisdiction ?? jurisdictionFor(input.country, input.region);
    const name = fullName?.trim() || null;
    const law = DEADLINE_LAW[jurisdiction];

    let deadline: string[] = [];
    if (law && legalDueAt) {
        const passed = legalDueAt.getTime() <= now.getTime();
        deadline = [
            "",
            passed
                ? `Under ${law}, you were required to respond by ${formatLetterDate(legalDueAt)}. That deadline has passed.`
                : `Under ${law}, you are required to respond by ${formatLetterDate(legalDueAt)}.`,
        ];
    }

    const body = [
        `Hello ${serviceName} team,`,
        "",
        `I am following up on my request of ${formatLetterDate(sentAt)} to delete my ${serviceName} account and all personal data you hold about me.` +
            (accountEmail ? ` The email address on the account is: ${accountEmail}` : ""),
        ...deadline,
        "",
        "I have not yet received confirmation that my data has been deleted. Please:",
        "- Delete my account and all personal data associated with it, if you have not already",
        "- Confirm in writing once the deletion is complete",
        "- If you need to verify my identity, reply to this email and tell me what you need",
        "",
        "Thank you,",
        ...(name ? [name] : []),
    ].join("\n");

    return { body, templateKey: `follow_up:${jurisdiction}` };
}

// Safe defaults for accounts added from a password manager. Government, banks and lenders (student
// loans and aid included), schools, healthcare, utilities and email providers come in as Keep ("check
// before deleting"), never as something to delete: losing one of those accounts can cost the user
// money, records or access. The rules are the shared ones in lib/protected-senders.ts.
import { protectedReason, type ProtectedReason } from "@/lib/protected-senders";

/** Reasons an imported account starts as Keep. Shipping is protected from Newsletters, but deleting a courier account is harmless. */
export const KEEP_BY_DEFAULT: ReadonlySet<ProtectedReason> = new Set<ProtectedReason>([
    "government",
    "financial",
    "education",
    "healthcare",
    "utilities",
    "email_provider",
]);

/** The category a new service gets when the rules know what it is, so risk scoring sees its data type */
const CATEGORY_FOR_REASON: Partial<Record<ProtectedReason, string>> = {
    government: "Government & Identity",
    financial: "Financial & Payments",
    education: "Education",
    healthcare: "Health & Fitness",
    utilities: "Telecom & Utilities",
    email_provider: "Email & Communication",
};

export type ImportDefaults = {
    /** Starts as Keep ("check before deleting") */
    keep: boolean;
    reason: ProtectedReason | null;
    /** Category for a service we create; null leaves it to the nightly categoriser */
    category: string | null;
};

export function importDefaults(service: { domain: string; category?: string | null }): ImportDefaults {
    const reason = protectedReason({ domain: service.domain, category: service.category ?? null });
    return {
        keep: reason !== null && KEEP_BY_DEFAULT.has(reason),
        reason,
        category: reason ? CATEGORY_FOR_REASON[reason] ?? null : null,
    };
}

/** The user's choice for an entry in the import review */
export type ImportChoice = "keep" | "not_mine" | null;

export function parseImportChoice(v: unknown): ImportChoice {
    return v === "keep" || v === "not_mine" ? v : null;
}

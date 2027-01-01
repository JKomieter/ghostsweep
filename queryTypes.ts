import type { MoneySum } from "@/lib/money";
import type { BreachCheckStatus } from "@/lib/breaches";
// Value Recovery types
export type RiskLevel = "safe" | "caution" | "high_risk" | "unknown";

export type FoundValue = {
    idx: number;
    id: string;
    user_id: string;
    type: "gift_card" | "coupon" | "rewards" | "refund" | "subscription";
    service_id: string | null;
    service_name: string | null; // null on locked free-tier items
    amount: string;
    email_id: string;
    email_subject: string | null;
    email_date: string | null;
    email_from: string | null;
    code: string | null;
    pin: string | null;
    redemption_url: string | null;
    expiry_date: string | null;
    status: "active" | "recovered" | "expired" | "ignored" | "canceled" | "kept" |null;
    detected_at: string | null;
    recovered_at: string | null;
    cancel_url: string | null;
    cancel_instructions: Array<string> | null;
    email_body_snippet: string | null;
    logo_url: string | null;
    created_at: string | null;
    updated_at: string | null;
    // Risk protection fields
    risk_level: RiskLevel | null;
    is_verified: boolean | null;
    warning_message: string | null;
    // Free tier: code/pin/link withheld until upgrade (has_secret says whether there's anything to unlock)
    locked?: boolean;
    has_secret?: boolean;
    // Value Recovery rules (ghostsweep-api/src/utils/value-rules.ts)
    confidence?: "high" | "medium" | "low" | null;
    match_rule?: string | null;
    expiry_state?: "active" | "expired" | "unknown" | "likely_expired" | null;
    merged_into?: string | null;
    user_label?: "not_recoverable" | "already_used" | "correct" | null;
    /** Counts in the headline total */
    counted?: boolean;
    /** The amount in integer cents (amount is dollars, kept for old callers) */
    amount_cents?: number;
    /** null until a scan reads it */
    currency?: string | null;
    /** Whether the balance was checked with the merchant (never, today): shown instead of "High confidence" */
    balance_checked?: boolean;
    /** A later email shows the code was redeemed: out of the totals until the user says it isn't */
    detected_used?: boolean;
    used_evidence_date?: string | null;
    /** Earlier emails merged into this one (repeat reminders) */
    duplicate_count?: number;
};

export type ValueView = "open" | "recoverable" | "possible" | "expired" | "hidden" | "recovered";

export interface ValueRecoveryQueryResult {
    plan: "free" | "pro";
    blurred: boolean;
    previewOnly: boolean;
    previewCount: number | null;
    /** Headline total in cents: exactly the sum of the "recoverable" list */
    /** Per currency (lib/money.ts) */
    total: MoneySum;
    /** Medium items and likely-expired ones: "Possible: $X to check" (cents) */
    possible: MoneySum;
    totalCount: number;
    recoveredCount: number;
    values: FoundValue[];
}
import { UserService, Service, DeletionRequest, UserBreach, Breach, ServiceDeletionPlaybook, Plan, DeletionMethod } from "./types";


export interface UserServicesQueryResult {
    userServices: Array<Partial<UserService> & { service: Service, deletion_request: DeletionRequest | null, user_breaches?: Array<{ id: string }> }> | null;
    total: number
    page: number,
    pageSize: number,
    hasMore: boolean,
    gated: boolean,
    currentPlan: Plan,
    hiddenCount: number
    freeLimit: number
    shownCount: number
}

export type DeletionRequestListRow = Pick<
    DeletionRequest,
    | "id"
    | "status"
    | "deletion_method"
    | "sender_email"
    | "receiver_email"
    | "sent_at"
    | "completed_at"
    | "created_at"
    | "updated_at"
    | "last_reply_at"
    | "last_reply_snippet"
    | "follow_up_count"
    | "next_follow_up_at"
    | "user_notes"
    | "gmail_message_id"
    | "thread_id"
> & {
    user_service: Pick<UserService, "id" | "service_id"> & {
        service: Pick<Service, "id" | "name" | "domain" | "logo_url" | "category" | "is_breached">;
    };
};

export interface DeletionRequestsQueryResult {
    requests: DeletionRequestListRow[];
    total: number;
    page: number;
    pageSize: number;
}

export interface UserServiceDetailsQueryResult {
    userService: UserService & { service: Service } | null;
    userBreaches: Array<UserBreach & { breach: Breach }> | null;
    deletionRequest: DeletionRequest | null
}

export interface DashboardMetricsQueryResult {
    service_count: number;
    breach_count: number;
    last_scan_date: string | null;
    pending_requests: number;
    responded_requests: number;
    security_score: {
        score: number | null;
        grade: string | null;
        last_calculated_at: string | null;
    };
}

export interface UserBreachesQueryResult {
    userBreaches: Array<UserBreach & { breach: Breach; service: { id: string; name: string | null; domain: string | null; logo_url: string | null } | null }> | null;
    /** Every distinct breach HIBP lists for the connected addresses, account found or not; null when the inbox breaches didn't load */
    total: number | null
    /** Whether the breach check ran (lib/breaches.ts) */
    check: BreachCheckStatus;
    /** Breaches for a connected address where we didn't find the account (lib/breaches.ts loadInboxBreaches) */
    inboxBreaches?: { id: string; email: string; connected: boolean; breach: Breach | null }[];
    inboxBreachesError?: boolean;
    gated: boolean;
    currentPlan: Plan
}

export interface UserBreachDetailsQueryResult {
    userBreach: UserBreach & { breach: Breach | null, service: Service } | null;
    total: number;
}

export interface ServiceDeletionPlaybookQueryResult {
    playbook: ServiceDeletionPlaybook | null
}

export type Grouped = {
    playbook: Pick<ServiceDeletionPlaybook, "deletion_method" | "deletion_url" | "steps" | "deletion_email">;
    resolved_method: DeletionMethod;
    id: string;
    user_id: string;
    service_id: string;
    first_seen_at: string;
    last_seen_at: string;
    email_count: number;
    service: Pick<Service, "id" | "name" | "domain" | "category" | "logo_url">
}[]

export interface BulkUserServicesQueryResult {
    inputCount: number;
    foundCount: number;
    grouped: {
        email: Grouped;
        link: Grouped;
        manual: Grouped
    },
    counts: {
        email: number,
        link: number,
        manual: number,
        total: number,
    },
    missingIds: string[]
}
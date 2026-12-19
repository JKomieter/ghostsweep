// The dashboard's next-step plan: the user's risky accounts, riskiest first, a few at a time, so
// cleanup is a short list instead of hundreds of rows. Kept and deleted accounts stay in their step
// with a tick, so the user sees each step fill up. Shared by app/api/dashboard/progress and the
// dashboard so the plan, the Privacy Score and the free preview can't disagree.

import { pickPreviewIds } from "@/lib/free-preview";
import { compareAccountRisk, privacyScore, type AccountRisk, type ScoredAccount } from "@/lib/risk-score";

/** Accounts per step: few enough to finish in one sitting */
export const PLAN_STEP_SIZE = 5;

type Ranked = { id: string; last_seen_at: string | null; risk: AccountRisk };

export type PlanAccount = Ranked & {
    /** Has a deletion request (sent, or the user marked it deleted) */
    closed: boolean;
    /** The user chose to keep it (Keep, stored as is_whitelisted) */
    kept: boolean;
};

const handled = (a: PlanAccount) => a.closed || a.kept;

/**
 * The accounts a free user can see: a fixed set of their riskiest, picked across every account
 * (deleted and kept included) so acting on one never pulls a hidden account into view. The Accounts
 * page uses the same function.
 */
export function freePreviewIds(accounts: Ranked[], limit: number): Set<string> {
    return pickPreviewIds(accounts, limit, { id: (a) => a.id, compare: compareAccountRisk });
}

export type NextSteps<T> = {
    /** The current step's accounts, riskiest first, handled ones included */
    batch: T[];
    /** 1-based; 0 when there's nothing risky */
    step: number;
    steps: number;
    /** Risky accounts deleted or kept */
    handled: number;
    /** Risky accounts in the plan */
    total: number;
    /** Every risky account is handled */
    done: boolean;
};

/**
 * Medium and high risk accounts in risk order, cut into steps. The current step is the first one
 * with an account still to handle; when all are handled it's the last step, shown as finished.
 * visibleIds limits the plan to what the user can see (the free preview).
 */
export function nextSteps<T extends PlanAccount>(
    accounts: T[],
    opts: { visibleIds?: Set<string> | null; stepSize?: number } = {},
): NextSteps<T> {
    const size = opts.stepSize ?? PLAN_STEP_SIZE;
    const risky = accounts
        .filter((a) => a.risk.level !== "low" && (!opts.visibleIds || opts.visibleIds.has(a.id)))
        .sort(compareAccountRisk);
    const steps = Math.ceil(risky.length / size);
    const stepOf = (i: number) => risky.slice(i * size, (i + 1) * size);

    let current = 0;
    while (current < steps && stepOf(current).every(handled)) current++;
    const done = current >= steps;
    const shown = done ? Math.max(steps - 1, 0) : current;

    return {
        batch: stepOf(shown),
        step: steps === 0 ? 0 : shown + 1,
        steps,
        handled: risky.filter(handled).length,
        total: risky.length,
        done,
    };
}

type Scored = { id: string; scored: ScoredAccount };

/** How many points the Privacy Score goes up if this open account is deleted */
export function scoreGain(open: Scored[], id: string): number {
    const now = privacyScore(open.map((a) => a.scored)).score;
    const after = privacyScore(open.filter((a) => a.id !== id).map((a) => a.scored)).score;
    return Math.max(0, after - now);
}

/** Points the user's deletions have won back: today's score against the same accounts with none deleted */
export function pointsWonBack(accounts: (Scored & { closed: boolean })[]): number {
    const before = privacyScore(accounts.map((a) => a.scored)).score;
    const now = privacyScore(accounts.filter((a) => !a.closed).map((a) => a.scored)).score;
    return Math.max(0, now - before);
}

/**
 * The dashboard shows one upgrade offer at a time. When a free user has handled every account in
 * their preview and more risky accounts are hidden, the plan itself makes the offer (it's the moment
 * it helps), and the scan-results teaser steps aside. Otherwise the teaser is the only offer.
 */
export function planMakesUpgradeOffer(plan: { isFree: boolean; done: boolean; total: number; lockedRisky: number } | null | undefined): boolean {
    return Boolean(plan && plan.isFree && plan.done && plan.total > 0 && plan.lockedRisky > 0);
}

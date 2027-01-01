// Money in the currency it was written in. Totals are kept per currency and never converted: "$120 + £45".
// An amount whose currency we don't know (found_values.currency is null until a scan reads it) is shown without a
// symbol, is counted in `unknown`, and stays out of every total. Same rules as ghostsweep-api/src/utils/money.ts.

/** Cents per currency code */
export type MoneyTotals = Record<string, number>;
export type MoneySum = { totals: MoneyTotals; /** How many amounts have no known currency */ unknown: number };
export type Amount = { amount: unknown; currency?: string | null };

export const NO_MONEY: MoneySum = { totals: {}, unknown: 0 };

export function sumMoney(rows: Amount[]): MoneySum {
    const totals: MoneyTotals = {};
    let unknown = 0;
    for (const r of rows) {
        const cents = Math.round(Number(r.amount) || 0);
        if (cents <= 0) continue;
        if (r.currency) totals[r.currency] = (totals[r.currency] ?? 0) + cents;
        else unknown++;
    }
    return { totals, unknown };
}

/** Every total times `n`: a year from a month. */
export const times = (s: MoneySum, n: number): MoneySum => ({
    totals: Object.fromEntries(Object.entries(s.totals).map(([c, cents]) => [c, cents * n])),
    unknown: s.unknown,
});

export const hasTotal = (s: MoneySum) => Object.keys(s.totals).length > 0;
export const hasMoney = (s: MoneySum) => hasTotal(s) || s.unknown > 0;

/** "$20", "£4.50", or "20" when the currency is unknown. */
export function formatMoney(cents: number, currency: string | null | undefined): string {
    const whole = Math.round(cents);
    const digits = { minimumFractionDigits: whole % 100 ? 2 : 0, maximumFractionDigits: 2 };
    return (whole / 100).toLocaleString("en-US", currency ? { style: "currency", currency, ...digits } : digits);
}

/** "$120 + £45", largest number first; "3 to check" when no currency is known yet; "$0" when there's nothing. */
export function formatSum(s: MoneySum): string {
    const parts = Object.entries(s.totals).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c, cents]) => formatMoney(cents, c));
    return parts.length ? parts.join(" + ") : s.unknown > 0 ? `${s.unknown} to check` : "$0";
}

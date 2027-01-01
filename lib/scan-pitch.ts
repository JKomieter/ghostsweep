// The upgrade headline built from what this user's own scan found, shared by the upgrade dialog
// (upgrade_paywall.tsx) and the free-scan teaser (freemium_upgrade_teaser.tsx). Safe for client components.

import { formatSum, hasTotal, type MoneySum } from "@/lib/money";

export type ScanFinds = {
    /** Accounts holding the user's data (app/api/dashboard/overview) */
    accounts: number;
    /** Breaches linked to those accounts; null when the check failed or hasn't run (lib/breaches.ts) */
    breaches: number | null;
    /** Claimable gift cards and credits */
    value: MoneySum;
};

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * "214 accounts hold your data, 9 breaches exposed them, and $43.00 is waiting to be claimed."
 * Only states what the scan actually found: zero or unknown counts are left out, and with no
 * accounts and no money there is no personal headline (null).
 */
export function scanHeadline({ accounts, breaches, value }: ScanFinds): string | null {
    const parts: string[] = [];
    if (accounts > 0) parts.push(`${plural(accounts, "account holds", "accounts hold")} your data`);
    if (accounts > 0 && breaches && breaches > 0) parts.push(`${plural(breaches, "breach", "breaches")} exposed ${accounts === 1 ? "it" : "them"}`);
    if (hasTotal(value)) parts.push(`${formatSum(value)} is waiting to be claimed`);
    else if (value.unknown > 0) parts.push(`${plural(value.unknown, "gift card or credit is", "gift cards or credits are")} waiting to be claimed`);
    if (parts.length === 0) return null;
    const sentence = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
    return sentence.charAt(0).toUpperCase() + sentence.slice(1) + ".";
}

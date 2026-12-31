// The first load of each dashboard page, shared by the page and by everything that loads it early (the menu,
// account rows, Quick Find), so the early load always lands where the page looks for it.
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { ACCOUNTS_PAGE_SIZE } from "@/lib/account-paging";
import type { ValueRecoveryQueryResult } from "@/queryTypes";
import type { AccountsResult } from "./accounts/accounts_table";

async function getJson<T>(url: string, message: string): Promise<T> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(message);
    return res.json();
}

export type AccountsFilters = { status: string; sort: string; search: string; email: string; whitelisted: string; page: number };
export const DEFAULT_ACCOUNTS: AccountsFilters = { status: "all", sort: "risk", search: "", email: "all", whitelisted: "", page: 1 };

export const accountsQuery = (f: AccountsFilters) =>
    queryOptions({
        queryKey: ["accounts", f.status, f.sort, f.search, f.email, f.whitelisted, f.page],
        queryFn: () => {
            const params = new URLSearchParams();
            if (f.status !== "all") params.set("status", f.status);
            if (f.sort !== "risk") params.set("sort", f.sort);
            if (f.search) params.set("search", f.search);
            if (f.email !== "all") params.set("email", f.email);
            if (f.whitelisted) params.set("whitelisted", f.whitelisted);
            params.set("page", String(f.page));
            params.set("pageSize", String(ACCOUNTS_PAGE_SIZE));
            return getJson<AccountsResult>(`/api/dashboard/accounts?${params}`, "Failed to fetch accounts");
        },
    });

export const accountDetailsQuery = <T>(id: string) =>
    queryOptions({
        queryKey: ["account_details", id],
        queryFn: () => getJson<T>(`/api/dashboard/accounts/${id}`, "Failed to fetch account details"),
    });

export const valueQuery = (tab: string, sort: string, view: string) =>
    queryOptions({
        queryKey: ["value-recovery", tab, sort, view],
        queryFn: () => {
            const params = new URLSearchParams();
            if (tab !== "all") params.set("type", tab);
            if (sort) params.set("sort", sort);
            params.set("view", view);
            return getJson<ValueRecoveryQueryResult>(`/api/dashboard/value-recovery?${params}`, "Failed to load value recovery data.");
        },
    });

export const subscriptionsQuery = <T>(tab: string, sort: string, filter: string) =>
    queryOptions({
        queryKey: ["subscriptions", tab, sort, filter],
        queryFn: () => {
            const params = new URLSearchParams();
            if (tab !== "active") params.set("status", tab);
            if (sort) params.set("sort", sort);
            if (filter !== "all") params.set("frequency", filter);
            return getJson<T>(`/api/dashboard/subscriptions?${params}`, "Failed to load subscriptions data.");
        },
    });

export const newslettersQuery = <T>(tab: string, frequency: string, sort: string) =>
    queryOptions({
        queryKey: ["newsletters", tab, frequency, sort],
        queryFn: () => {
            const params = new URLSearchParams();
            if (tab !== "active") params.set("status", tab);
            if (frequency !== "all") params.set("frequency", frequency);
            if (sort) params.set("sort", sort);
            return getJson<T>(`/api/dashboard/newsletters?${params}`, "Failed to load newsletters data.");
        },
    });

/** What each page shows when it's opened from the menu. */
export const FIRST_VIEW = { value: ["all", "value", "recoverable"], subscriptions: ["active", "cost", "all"], newsletters: ["active", "all", "frequency"] } as const;

/** Loaded this recently: pointing at the same thing again doesn't ask the server again. */
const EARLY_LOAD_FRESH_MS = 30_000;

/** Start loading a page's data. Errors are left for the page itself to show. */
export function loadPageEarly(client: QueryClient, href: string) {
    const staleTime = EARLY_LOAD_FRESH_MS;
    switch (href) {
        case "/dashboard/accounts": return client.prefetchQuery({ ...accountsQuery(DEFAULT_ACCOUNTS), staleTime });
        case "/dashboard/value-recovery": return client.prefetchQuery({ ...valueQuery(...FIRST_VIEW.value), staleTime });
        case "/dashboard/subscriptions": return client.prefetchQuery({ ...subscriptionsQuery(...FIRST_VIEW.subscriptions), staleTime });
        case "/dashboard/newsletters": return client.prefetchQuery({ ...newslettersQuery(...FIRST_VIEW.newsletters), staleTime });
    }
}

export function loadAccountEarly(client: QueryClient, id: string) {
    return client.prefetchQuery({ ...accountDetailsQuery(id), staleTime: EARLY_LOAD_FRESH_MS });
}

/**
 * Keep a list on screen while it's re-sorted. Only for sorting: after a tab or filter change the old rows
 * aren't in the new list, and someone could select or unsubscribe one of them by mistake.
 */
export function keepWhileSorting(key: readonly unknown[], sortIndex: number) {
    return <T,>(previous: T | undefined, query: { queryKey: readonly unknown[] } | undefined): T | undefined =>
        query && query.queryKey.every((part, i) => i === sortIndex || part === key[i]) ? previous : undefined;
}

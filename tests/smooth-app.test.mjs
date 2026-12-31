// The app felt rough: two clicks to change page, cards that pushed each other down, and nothing loaded early.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { QueryClient } from "@tanstack/react-query";

const q = await import("../app/(protected)/dashboard/_components/dashboard_queries.ts");
const read = (p) => readFileSync(new URL(`../app/(protected)/dashboard/${p}`, import.meta.url), "utf8");

async function urlsFor(run) {
    const real = globalThis.fetch, urls = [];
    globalThis.fetch = async (u) => (urls.push(String(u)), new Response("{}"));
    try { await run(new QueryClient()); } finally { globalThis.fetch = real; }
    return urls;
}

test("loading a page early asks for exactly what the page opens with", async () => {
    const start = (page, name) => new RegExp(`\\[${name}, set\\w+\\] = useState(?:<\\w+>)?\\("(\\w+)"\\)`).exec(read(page))?.[1];
    assert.deepEqual([...q.FIRST_VIEW.value], ["tab", "sort", "view"].map((n) => start("value-recovery/page.tsx", n)));
    assert.deepEqual([...q.FIRST_VIEW.subscriptions], ["tab", "sort", "filter"].map((n) => start("subscriptions/page.tsx", n)));
    assert.deepEqual([...q.FIRST_VIEW.newsletters], ["tab", "frequencyFilter", "sort"].map((n) => start("newsletters/page.tsx", n)));
});

test("pointing at the same page twice loads it once, and other pages load nothing", async () => {
    const urls = await urlsFor(async (client) => {
        await q.loadPageEarly(client, "/dashboard/accounts");
        await q.loadPageEarly(client, "/dashboard/accounts");
        await q.loadPageEarly(client, "/dashboard/billing");
    });
    assert.deepEqual(urls, ["/api/dashboard/accounts?page=1&pageSize=25"]);
});

test("old rows stay only while re-sorting, never after a tab or filter change", () => {
    const keep = q.keepWhileSorting(["newsletters", "active", "all", "recent"], 3);
    const from = (...queryKey) => keep("rows", { queryKey });
    assert.equal(from("newsletters", "active", "all", "frequency"), "rows");
    assert.equal(from("newsletters", "unsubscribed", "all", "recent"), undefined);
    assert.equal(from("newsletters", "active", "weekly", "recent"), undefined);
    assert.equal(keep(undefined, undefined), undefined);
});

test("page fades never move or trap the fixed bars, and respect reduced motion", () => {
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
    assert.doesNotMatch(/@keyframes page-in \{[\s\S]*?\n\}/.exec(css)[0], /transform/);
    assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.animate-page-in \{ animation: none; \}/);
});

test("logging out still clears what the app remembers", () => {
    assert.match(readFileSync(new URL("../utils/client-logout.ts", import.meta.url), "utf8"), /window\.location\.href = redirectTo/);
});

// Ad pixels: the Reddit Pixel (lib/reddit-pixel.ts), the Meta Pixel's event gate (lib/meta-pixels.ts) and
// the EU/EEA/UK geo-gate both share (lib/ad-consent.ts, lib/ad-region.ts). Runs against a fake browser
// (window/document/navigator/storage/fetch), so no request ever leaves the test.
// Also guards the two rules that keep the Reddit Pixel private: only lib/reddit-pixel.ts calls Reddit,
// and the CSP never allows pixel-config.reddit.com (the remote config that turns on email/phone scraping).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function fakeStorage() {
    const store = new Map();
    return { store, getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
}

/**
 * A fresh fake browser. `region` is what /api/ad-region answers: "allowed", "blocked" or "error".
 * `appended` collects script tags the helper adds; `regionCalls` counts requests to /api/ad-region.
 */
function fakeBrowser({ gpc = false, region = "allowed" } = {}) {
    const appended = [];
    const browser = { appended, regionCalls: 0 };
    globalThis.window = globalThis;
    delete globalThis.rdt;
    delete globalThis.fbq;
    globalThis.document = {
        createElement: (tag) => ({ tag }),
        head: { appendChild: (el) => appended.push(el) },
    };
    Object.defineProperty(globalThis, "navigator", { value: { globalPrivacyControl: gpc }, configurable: true });
    globalThis.localStorage = fakeStorage();
    globalThis.sessionStorage = fakeStorage();
    globalThis.fetch = async (url) => {
        assert.equal(url, "/api/ad-region");
        browser.regionCalls++;
        if (region === "error") throw new Error("offline");
        return { ok: true, json: async () => ({ allowed: region === "allowed" }) };
    };
    return browser;
}

/** Lets the consent decision (a fetch and a few promise hops) settle */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

let n = 0;
/** Imports a fresh copy of a module (and its app imports), reading env vars at load like Next.js inlines them */
async function load(path, env = {}) {
    for (const k of ["NEXT_PUBLIC_REDDIT_PIXEL_ID", "NEXT_PUBLIC_REDDIT_PIXEL_IN_DEV"]) delete process.env[k];
    Object.assign(process.env, env);
    return import(`${path}?case=${n++}`);
}
const loadPixel = (env) => load("../lib/reddit-pixel.ts", env);

const ENABLED = { NEXT_PUBLIC_REDDIT_PIXEL_ID: "a2_test", NEXT_PUBLIC_REDDIT_PIXEL_IN_DEV: "true" };
const queue = () => globalThis.rdt.callQueue.map((args) => [...args]);

beforeEach(() => fakeBrowser());

test("PageVisit loads Reddit's script once and sends init before any event", async () => {
    const { appended } = fakeBrowser();
    const px = await loadPixel(ENABLED);
    px.trackRedditPageVisit();
    px.trackRedditPageVisit();
    await settle();
    assert.equal(appended.length, 1);
    assert.equal(appended[0].src, "https://www.redditstatic.com/ads/pixel.js");
    assert.deepEqual(queue(), [["init", "a2_test"], ["track", "PageVisit"], ["track", "PageVisit"]]);
});

test("an event fired before the first PageVisit still follows init, and order is kept", async () => {
    const px = await loadPixel(ENABLED);
    px.trackRedditPurchase({ value: 12.99, currency: "USD", conversionId: "cs_test_1" });
    px.trackRedditPageVisit();
    await settle();
    assert.deepEqual(queue().map(([cmd, e]) => e ?? cmd), ["a2_test", "Purchase", "PageVisit"]);
});

test("Purchase sends only value, currency and conversionId, once per checkout session", async () => {
    const px = await loadPixel(ENABLED);
    const purchase = { value: 59.99, currency: "USD", conversionId: "cs_test_2", email: "a@b.com", plan: "pro" };
    px.trackRedditPurchase(purchase);
    px.trackRedditPurchase(purchase);
    await settle();
    const purchases = queue().filter(([, e]) => e === "Purchase");
    assert.deepEqual(purchases, [["track", "Purchase", { value: 59.99, currency: "USD", conversionId: "cs_test_2" }]]);
});

test("Purchase with a bad value, currency or missing session ID is dropped", async () => {
    const px = await loadPixel(ENABLED);
    px.trackRedditPurchase({ value: NaN, currency: "USD", conversionId: "cs_a" });
    px.trackRedditPurchase({ value: 12.99, currency: "usd", conversionId: "cs_b" });
    px.trackRedditPurchase({ value: 12.99, currency: "USD", conversionId: "" });
    await settle();
    assert.equal(globalThis.rdt, undefined);
});

test("SignUp is sent once per browser, even across page loads", async () => {
    const first = await loadPixel(ENABLED);
    first.trackRedditSignUp();
    first.trackRedditSignUp();
    await settle();
    assert.deepEqual(queue().filter(([, e]) => e === "SignUp"), [["track", "SignUp"]]);

    // New page load (fresh modules), same localStorage
    delete globalThis.rdt;
    const second = await loadPixel(ENABLED);
    second.trackRedditSignUp();
    await settle();
    assert.equal(globalThis.rdt, undefined);
});

test("nothing loads without a pixel ID, or in development without NEXT_PUBLIC_REDDIT_PIXEL_IN_DEV", async () => {
    for (const env of [{}, { NEXT_PUBLIC_REDDIT_PIXEL_ID: "a2_test" }]) {
        const browser = fakeBrowser();
        const px = await loadPixel(env);
        px.trackRedditPageVisit();
        px.trackRedditSignUp();
        await settle();
        assert.equal(browser.appended.length, 0);
        assert.equal(browser.regionCalls, 0);
        assert.equal(globalThis.rdt, undefined);
    }
});

for (const [why, opts] of [
    ["an EU/EEA/UK visitor", { region: "blocked" }],
    ["a failed region check", { region: "error" }],
    ["Global Privacy Control", { gpc: true }],
]) {
    test(`Reddit: nothing loads, and SignUp isn't used up, for ${why}`, async () => {
        const browser = fakeBrowser(opts);
        const px = await loadPixel(ENABLED);
        px.trackRedditPageVisit();
        px.trackRedditSignUp();
        px.trackRedditPurchase({ value: 12.99, currency: "USD", conversionId: "cs_gated" });
        await settle();
        assert.equal(browser.appended.length, 0);
        assert.equal(globalThis.rdt, undefined);
        assert.equal(globalThis.localStorage.store.size, 0);
    });
}

test("Meta: events are sent only where ad pixels are allowed", async () => {
    for (const [region, expected] of [["allowed", 1], ["blocked", 0], ["error", 0]]) {
        fakeBrowser({ region });
        const sent = [];
        globalThis.fbq = (...args) => sent.push(args);
        const meta = await load("../lib/meta-pixels.ts");
        meta.event("Purchase", { value: 12.99, currency: "USD" }, { eventID: "cs_1" });
        await settle();
        assert.equal(sent.length, expected, `region ${region}`);
    }
});

test("ad consent: asks the server once per tab, never with Global Privacy Control, and fails closed", async () => {
    let browser = fakeBrowser({ region: "allowed" });
    let consent = await load("../lib/ad-consent.ts");
    assert.equal(await consent.adPixelsAllowed(), true);
    assert.equal(await consent.adPixelsAllowed(), true);
    assert.equal(browser.regionCalls, 1);
    // Next page load in the same tab: answered from sessionStorage
    consent = await load("../lib/ad-consent.ts");
    assert.equal(await consent.adPixelsAllowed(), true);
    assert.equal(browser.regionCalls, 1);

    browser = fakeBrowser({ gpc: true });
    consent = await load("../lib/ad-consent.ts");
    assert.equal(await consent.adPixelsAllowed(), false);
    assert.equal(browser.regionCalls, 0);

    browser = fakeBrowser({ region: "error" });
    consent = await load("../lib/ad-consent.ts");
    assert.equal(await consent.adPixelsAllowed(), false);
    assert.equal(globalThis.sessionStorage.store.size, 0, "a failed check isn't cached, so it's retried");
});

test("ad region: EU, EEA and UK blocked; elsewhere allowed; unknown blocked in production only", async () => {
    const { adPixelsAllowedIn } = await import("../lib/ad-region.ts");
    for (const c of ["DE", "FR", "IE", "NL", "GR", "NO", "IS", "LI", "GB", "gb"]) {
        assert.equal(adPixelsAllowedIn(c, true), false, c);
    }
    for (const c of ["US", "CA", "AU", "CH", "IN"]) {
        assert.equal(adPixelsAllowedIn(c, true), true, c);
    }
    assert.equal(adPixelsAllowedIn(undefined, true), false);
    assert.equal(adPixelsAllowedIn(undefined, false), true);
});

test("first inbox: true only with no inboxes now and none ever connected; any error counts as not first", async () => {
    const { isFirstInboxConnection } = await import("../utils/first-inbox.ts");
    const fakeDb = (counts, failing) => ({
        from: (table) => {
            const q = {
                select: () => q,
                eq: () => q,
                in: () => q,
                then: (resolve) =>
                    resolve(table === failing ? { count: null, error: { message: "boom" } } : { count: counts[table] ?? 0, error: null }),
            };
            return q;
        },
    });
    assert.equal(await isFirstInboxConnection(fakeDb({}), "u1"), true);
    assert.equal(await isFirstInboxConnection(fakeDb({ gmail_accounts: 1 }), "u1"), false);
    assert.equal(await isFirstInboxConnection(fakeDb({ microsoft_accounts: 1 }), "u1"), false);
    assert.equal(await isFirstInboxConnection(fakeDb({ user_notifications: 1 }), "u1"), false);
    assert.equal(await isFirstInboxConnection(fakeDb({}, "user_notifications"), "u1"), false);
});

const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "tests", "public", "casa-evidence", "out", "build"]);
function* files(dir) {
    for (const name of readdirSync(dir)) {
        if (SKIP_DIRS.has(name)) continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) yield* files(path);
        else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(name)) yield path;
    }
}

test("only lib/reddit-pixel.ts talks to Reddit", () => {
    const offenders = [];
    for (const path of files(ROOT)) {
        const rel = relative(ROOT, path);
        if (rel === "lib/reddit-pixel.ts") continue;
        const src = readFileSync(path, "utf8");
        if (/\brdt\s*\(|window\.rdt\b|redditstatic\.com\/ads/.test(src)) offenders.push(rel);
    }
    assert.deepEqual(offenders, [], `Call Reddit through lib/reddit-pixel.ts instead:\n${offenders.join("\n")}`);
});

test("the CSP never allows pixel-config.reddit.com", () => {
    const config = readFileSync(join(ROOT, "next.config.ts"), "utf8");
    const directives = config.match(/"[a-z-]+-src [^"]*"/g) ?? [];
    assert.ok(directives.some((d) => d.includes("alb.reddit.com")), "expected the CSP directives to be found");
    assert.deepEqual(directives.filter((d) => d.includes("pixel-config")), []);
});

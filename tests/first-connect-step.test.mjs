// A new user used to get a popup over their breach result, a second connect panel above it, and a
// "Connect inbox" button that led to Settings. One result, then one connect step.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const { likelyProvider } = await import("../lib/connect-inbox.ts");
const ROOT = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), "utf8");
const PARTS = "app/(protected)/dashboard/_components/";

test("no popup opens over a new user's breach result", () => {
    assert.ok(!existsSync(new URL(`${PARTS}start_scan_onboarding_dialog.tsx`, ROOT)));
    assert.doesNotMatch(read("app/(protected)/dashboard/layout.tsx"), /Onboarding/);
});

test("the connect step sits right after the breaches and goes straight to the permission page", () => {
    const card = read(`${PARTS}signup_exposure_card.tsx`);
    assert.doesNotMatch(card, /\/dashboard\/settings/);
    const [list, connect, extras] = ["exposure.breaches.slice(0, SHOWN)", "<ConnectInboxButtons", "{profiles && ("].map((s) => card.indexOf(s));
    assert.ok(list > 0 && list < connect && connect < extras);
});

test("only one connect step shows at a time", () => {
    assert.match(read(`${PARTS}dashboard_page_title.tsx`), /!connectedEmail && exposureCardAbsent && \(/);
    assert.match(read(`${PARTS}next_step_plan.tsx`), /c\.key === "connect" && c\.done < c\.total\)\) return null/);
});

test("the example result says it isn't theirs and goes away once an inbox is connected", () => {
    const src = read(`${PARTS}example_scan_result.tsx`);
    assert.match(src, /<Pill>Example<\/Pill>/);
    assert.match(src, /These aren't your results/);
    assert.match(src, /if \(!data \|\| data\.connected\) return null/);
});

test("the button for their own kind of inbox comes first", () => {
    assert.equal(likelyProvider("a@gmail.com"), "gmail");
    assert.equal(likelyProvider("a@Hotmail.co.uk"), "outlook");
    assert.equal(likelyProvider("a@live.com"), "outlook");
    for (const other of ["a@yahoo.com", "a@notgmail.com", "a@gmail.com.example.org", "", null]) assert.equal(likelyProvider(other), null);
});

test("connect steps are counted without the person's address", () => {
    for (const f of [`${PARTS}connect_inbox_buttons.tsx`, "app/(protected)/dashboard/connect/connect-actions.tsx"]) {
        const events = read(f).match(/trackFunnel\(\{[^}]*\{[^}]*\}/g);
        assert.ok(events?.length > 0);
        for (const e of events) assert.doesNotMatch(e, /email|user/i);
    }
});

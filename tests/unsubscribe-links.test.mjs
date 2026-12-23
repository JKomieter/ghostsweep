// Unsubscribe links usually identify the recipient, but they were stored on the shared services row,
// so users were shown another user's link. Each user's own link comes first; the shared one is only
// used when nothing in it is personal.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { isPersonalUnsubscribeLink, pickUnsubscribe } = await import("../lib/unsubscribe-link.ts");

test("a user's own link wins, with one-click", () => {
    const r = pickUnsubscribe(
        { unsubscribe_url: "https://brew.com/u?t=ME", unsubscribe_method: "link", unsubscribe_one_click: true },
        { unsubscribe_url: "https://brew.com/u?t=SOMEONE_ELSE", unsubscribe_method: "link" },
    );
    assert.deepEqual(r, { url: "https://brew.com/u?t=ME", method: "link", oneClick: true });
});

test("another user's personal link on the shared row is never shown", () => {
    for (const url of ["https://brew.com/u?t=abc123", "https://x.com/unsub/jane%40gmail.com", "mailto:unsub-8f3a9c2b1d77e6aa@bounce.x.com"]) {
        assert.equal(pickUnsubscribe({ unsubscribe_url: null }, { unsubscribe_url: url, unsubscribe_method: "link" }).url, null, url);
    }
});

test("a generic shared link is still a fallback", () => {
    assert.equal(isPersonalUnsubscribeLink("https://www.example.com/unsubscribe"), false);
    assert.equal(pickUnsubscribe(null, { unsubscribe_url: "mailto:unsubscribe@x.com", unsubscribe_method: "email" }).url, "mailto:unsubscribe@x.com");
    assert.equal(pickUnsubscribe(null, { unsubscribe_url: null, unsubscribe_method: "manual" }).method, "manual");
});

test("the newsletter routes read the user's own link", () => {
    for (const p of ["app/api/dashboard/newsletters/route.ts", "app/api/dashboard/newsletters/nuke/route.ts"]) {
        const s = readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
        assert.ok(s.includes("pickUnsubscribe(us, service)"), p);
        assert.ok(!/unsubscribe_url:\s*service\?\.unsubscribe_url/.test(s), p);
        assert.ok(!/url:\s*service\?\.unsubscribe_url/.test(s), p);
    }
});


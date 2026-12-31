// /inbox-access tells people what a scan reads and keeps, so its claims have to stay true and complete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const content = await import("../app/(home)/inbox-access/content.ts");
const { STATIC_PAGES } = await import("../lib/sitemap-entries.ts");
const { requiresLogin } = await import("../utils/supabase/middleware.ts");
const all = JSON.stringify([content.STEPS, content.KEPT, content.NOT_KEPT, content.LATER, content.LEAVE, content.FAQS]);

test("the page is public and in the sitemap", () => {
    assert.equal(requiresLogin("/inbox-access"), false);
    assert.ok(STATIC_PAGES.some((p) => p.path === "/inbox-access"));
});

test("it says what people would want to know before connecting", () => {
    for (const fact of [/Gemini/, /whole mailbox/, /short preview/, /code or PIN/, /Spam and Trash/, /automatic scan/, /Delete all scanned data/]) {
        assert.match(all, fact);
    }
});

test("it doesn't promise more than the app does", () => {
    assert.doesNotMatch(all, /zero-storage|never stored|store nothing|read-only|100%|bank-(level|grade)|train/i);
});

test("the FAQ structured data matches the visible FAQ, and the buttons it names exist", () => {
    assert.deepEqual(content.faqSchema.mainEntity.map((e) => [e.name, e.acceptedAnswer.text]), content.FAQS.map((f) => [f.q, f.a]));
    const settings = readFileSync("app/(protected)/dashboard/settings/page.tsx", "utf8");
    assert.match(settings, /Delete all scanned data/);
    assert.match(settings, />Disconnect</);
});

test("the privacy policy says the same about AI and saved email details", () => {
    const policy = readFileSync("app/(home)/privacy/page.tsx", "utf8");
    assert.match(policy, /We use Google&apos;s Gemini AI/);
    assert.match(policy, /Google \(Gemini AI\), which receives parts of some emails/);
    // Same as the found_values row the scanner saves
    assert.match(policy, /sender, subject, date and\s+short preview, plus details such as the price, code or\s+PIN/);
});

// /saymine-alternative, and ref=saymine: a traffic source saved on new users, never a referral discount.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const { signupSourceFromRef, referralCodeFromRef, shouldSaveSignupSource } = await import("../lib/signup-source.ts");
const { FAQS, faqSchema } = await import("../app/(home)/saymine-alternative/content.ts");
const { FREE_PLAN } = await import("../lib/plans.ts");
const { buildSitemap } = await import("../lib/sitemap-entries.ts");

test("saymine is a source, not a referral code; real codes still work", () => {
    for (const ref of ["saymine", "SayMine", " saymine "]) {
        assert.equal(signupSourceFromRef(ref), "saymine");
        assert.equal(referralCodeFromRef(ref), null);
    }
    assert.equal(referralCodeFromRef("AbC123"), "AbC123");
    for (const ref of ["AbC123", "", null, undefined]) assert.equal(signupSourceFromRef(ref), null);
    assert.equal(referralCodeFromRef(null), null);
});

test("only a just-created user without a source gets one", () => {
    const now = new Date("2026-12-25T12:00:00Z");
    assert.equal(shouldSaveSignupSource({ created_at: "2026-12-25T11:59:50Z" }, now), true);
    assert.equal(shouldSaveSignupSource({ created_at: "2026-06-01T00:00:00Z" }, now), false);
    assert.equal(shouldSaveSignupSource({ created_at: "2026-12-25T11:59:50Z", user_metadata: { signup_source: "saymine" } }, now), false);
});

test("login never treats a source as a referral, and both sign-up routes carry it", () => {
    const login = read("app/login/page.tsx");
    assert.doesNotMatch(login, /referralCode = (searchParams|params)\.get\("ref"\)/);
    assert.match(login, /signup\(\{ email, password, captchaToken, ref \}\)/);
    assert.match(login, /\/api\/auth\/google\?ref=/);
    assert.match(read("app/login/action.ts"), /signup_source: source/);
    assert.match(read("app/api/auth/google/route.ts"), /cookieStore\.set\(SIGNUP_SOURCE_COOKIE, source/);
    assert.match(read("app/api/auth/callback/route.ts"), /updateUser\(\{ data: \{ signup_source: source \} \}\)/);
});

test("the FAQ structured data matches the visible FAQ, with the free limits from the plan data", () => {
    assert.deepEqual(faqSchema.mainEntity.map((e) => [e.name, e.acceptedAnswer.text]), FAQS.map((f) => [f.q, f.a]));
    const free = FAQS.find((f) => f.q === "Is it free?").a.toLowerCase();
    for (const f of FREE_PLAN.features) assert.equal(free.includes(f.text.toLowerCase()), !f.locked, f.text);
});

test("the page never says read-only, and is in the sitemap and footer", () => {
    assert.doesNotMatch(read("app/(home)/saymine-alternative/page.tsx") + JSON.stringify(FAQS), /read[- ]only/i);
    assert.ok(buildSitemap([]).some((e) => e.url === "https://www.ghostsweep.com/saymine-alternative"));
    assert.match(read("app/(home)/_components/site-footer.tsx"), /href: "\/saymine-alternative", label: "SayMine alternative"/);
});

// The /pricing page and the homepage share one pricing component and one price source (lib/plans.ts),
// and both Pro prices are in the HTML without clicking the billing toggle.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const { PAID_PLANS, FREE_PLAN } = await import("../lib/plans.ts");

test("prices match the live Stripe prices", () => {
    assert.equal(FREE_PLAN.price, "$0");
    assert.equal(PAID_PLANS.buster.price, "$14.99");
    assert.equal(PAID_PLANS.pro.price, "$12.99");
    assert.equal(PAID_PLANS.sentinel.price, "$89.00");
});

test("the pricing page and the homepage render the same pricing section", () => {
    assert.match(read("app/(home)/pricing/page.tsx"), /<PricingSection headingAs="h1" \/>/);
    assert.match(read("app/(home)/_components/home-page-client.tsx"), /import PricingSection from "\.\/pricing-section"/);
});

test("whichever billing option is selected, the other Pro price is shown too", () => {
    const src = read("app/(home)/_components/pricing-section.tsx");
    assert.match(src, /alt: `or \$\{PAID_PLANS\.pro\.price\}/);
    assert.match(src, /alt: `or \$\{PAID_PLANS\.sentinel\.price\}/);
    assert.match(src, /alt=\{proPrice\.alt\}/);
});

test("nav, footer and sitemap point to /pricing", () => {
    assert.match(read("app/(home)/_components/header.tsx"), /href: "\/pricing", label: "Pricing"/);
    assert.match(read("app/(home)/_components/site-footer.tsx"), /href: "\/pricing", label: "Pricing"/);
    assert.match(read("lib/sitemap-entries.ts"), /path: "\/pricing"/);
});

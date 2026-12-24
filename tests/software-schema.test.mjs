// Homepage SoftwareApplication JSON-LD: offers from the shared price source, no ratings or reviews.
import { test } from "node:test";
import assert from "node:assert/strict";

const { softwareApplicationSchema: s } = await import("../lib/software-schema.ts");
const { PRICES_USD } = await import("../lib/plans.ts");

test("offers match the shared prices", () => {
    assert.equal(s["@type"], "SoftwareApplication");
    assert.deepEqual(s.offers.map((o) => [o.name, o.price, o.priceCurrency]), [
        ["Free", "0.00", "USD"],
        ["Buster Pass", PRICES_USD.buster.toFixed(2), "USD"],
        ["Pro Monthly", PRICES_USD.pro.toFixed(2), "USD"],
        ["Pro Annual", PRICES_USD.sentinel.toFixed(2), "USD"],
    ]);
    assert.equal(s.offers[2].priceSpecification.billingDuration, "P1M");
    assert.equal(s.offers[3].priceSpecification.billingDuration, "P1Y");
});

test("no ratings or reviews, and it survives JSON", () => {
    const json = JSON.stringify(s);
    assert.doesNotMatch(json, /aggregateRating|review/i);
    assert.deepEqual(JSON.parse(json), s);
});

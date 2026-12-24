import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { marketingAllowed, MARKETING_OPT_IN_FROM } = await import("../lib/email/marketing-consent.ts");

const OLD = "2026-06-01T00:00:00Z";
const NEW = "2026-12-24T09:00:00Z";

test("new accounts get no marketing until they opt in", () => {
    assert.equal(marketingAllowed(null, NEW), false);
    assert.equal(marketingAllowed({ marketing_opt_out_at: null, marketing_opt_in_at: null }, NEW), false);
    assert.equal(marketingAllowed({ marketing_opt_in_at: "2026-12-25T00:00:00Z" }, NEW), true);
});

test("existing accounts keep marketing until they turn it off", () => {
    assert.equal(marketingAllowed(null, OLD), true);
    assert.equal(marketingAllowed({ marketing_opt_out_at: "2026-12-01T00:00:00Z" }, OLD), false);
});

test("opting out always wins", () => {
    assert.equal(marketingAllowed({ marketing_opt_out_at: "2026-12-26T00:00:00Z", marketing_opt_in_at: "2026-12-25T00:00:00Z" }, NEW), false);
});

test("the cut-off is the start of 2026-12-24 UTC", () => {
    assert.equal(MARKETING_OPT_IN_FROM.toISOString(), "2026-12-24T00:00:00.000Z");
    assert.equal(marketingAllowed(null, "2026-12-23T23:59:59Z"), true);
    assert.equal(marketingAllowed(null, "2026-12-24T00:00:00Z"), false);
});

test("Settings shows the same marketing state the email gate applies", () => {
    const src = readFileSync(new URL("../app/api/account/email-preferences/route.ts", import.meta.url), "utf8");
    assert.match(src, /marketing: marketingAllowed\(data, userCreatedAt\)/);
    assert.match(src, /marketing_opt_in_at/);
});

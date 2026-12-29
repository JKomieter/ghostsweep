// Deleting an account or changing a password needs a recent sign-in. The limit was 60 seconds, too short
// to sign in, open Settings and fill in the form, so people couldn't delete their accounts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../utils/recent-auth.ts", import.meta.url), "utf8");
const settings = readFileSync(new URL("../app/(protected)/dashboard/settings/page.tsx", import.meta.url), "utf8");

test("the sign-in limit leaves time to finish, and still expires", () => {
    const [, value] = src.match(/RECENT_AUTH_MAX_AGE_SECONDS = ([\d* ]+);/);
    const seconds = value.split("*").reduce((n, x) => n * Number(x), 1);
    assert.equal(seconds, 15 * 60);
});

test("when it runs out, the delete window says so and offers to sign in again", () => {
    assert.match(settings, /body\.code === REAUTH_REQUIRED_CODE/);
    assert.match(settings, /deleteNeedsSignIn && \([\s\S]*?Sign in again/);
});

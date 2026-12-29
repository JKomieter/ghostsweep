// The public checks say "we don't save what you enter here". The sign-up links used to carry the typed
// email in the address, where analytics and the Meta pixel could read it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const { emailFrom, rememberSignupEmail, takeSignupEmail } = await import("../lib/signup-email.ts");

function fakeStorage() {
    const m = new Map();
    return { setItem: (k, v) => m.set(k, v), getItem: (k) => m.get(k) ?? null, removeItem: (k) => m.delete(k), size: () => m.size };
}

test("no public page puts an email in a link", () => {
    const files = readdirSync("app/(home)", { recursive: true }).filter((f) => /\.tsx?$/.test(f));
    for (const f of files) assert.doesNotMatch(readFileSync(`app/(home)/${f}`, "utf8"), /[?&]email=/, f);
});

test("the email reaches the form once and is then gone; a domain isn't kept", () => {
    const storage = (globalThis.sessionStorage = fakeStorage());
    rememberSignupEmail(" me@example.com ");
    assert.equal(takeSignupEmail(), "me@example.com");
    assert.equal(takeSignupEmail(), null);
    rememberSignupEmail("me@example.com");
    rememberSignupEmail("example.com");
    assert.equal(storage.size(), 0);
    assert.equal(emailFrom("example.com"), null);
});

test("blocked storage doesn't break signing up", () => {
    const blocked = () => { throw new Error("blocked"); };
    globalThis.sessionStorage = { setItem: blocked, getItem: blocked, removeItem: blocked };
    rememberSignupEmail("me@example.com");
    assert.equal(takeSignupEmail(), null);
});

test("the checker API saves nothing, and both checkers show the note", () => {
    assert.doesNotMatch(readFileSync("app/api/breach_check/route.ts", "utf8"), /\.(insert|upsert|update)\(|redis\.set|console\.\w+\([^)]*\b(query|account)\s*[,)]/);
    for (const f of ["app/(home)/breach-check/page.tsx", "app/(home)/_components/home-page-client.tsx"]) assert.match(readFileSync(f, "utf8"), /<BreachCheckNote/, f);
});

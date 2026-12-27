// Deleting an account is permanent, so the reason we keep must not say who left. It used to include their email.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("only the reason is kept after an account is deleted", () => {
    const src = readFileSync(new URL("../app/api/account/delete/route.ts", import.meta.url), "utf8");
    const saved = src.match(/\.from\("deleted_users"\)\s*\.insert\(([^)]*)\)/);
    assert.equal(saved?.[1], "{ reason }");
    assert.doesNotMatch(src, /user\.email/);
});

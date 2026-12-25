// One Privacy Score everywhere: worked out live, never read from the old saved scores, and no score
// (rather than 100) when there's nothing to score.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const { loadPrivacyScore } = await import("../lib/privacy-score.ts");
const { scoreLevel } = await import("../lib/risk-score.ts");

function fakeSupabase(tables) {
    return {
        from(table) {
            const result = { data: tables[table] ?? [], error: null };
            const query = { then: (resolve) => resolve(result) };
            for (const m of ["select", "eq", "order", "range"]) query[m] = () => query;
            return query;
        },
    };
}
const account = (id, over = {}) => ({
    id, service_id: `s${id}`, is_spam: false, is_account: true, status: null, source: "gmail",
    first_seen_at: "2026-01-01T00:00:00Z", last_seen_at: new Date().toISOString(), services: { category: "Gaming", domain: "example.com" }, ...over,
});

test("no accounts means no score, not 100", async () => {
    assert.equal(await loadPrivacyScore(fakeSupabase({}), "u"), null);
    const newsletter = account("1", { is_account: false, is_spam: true });
    assert.equal(await loadPrivacyScore(fakeSupabase({ user_services: [newsletter] }), "u"), null);
});

test("closing every account still leaves a score", async () => {
    const supabase = fakeSupabase({ user_services: [account("1")], deletion_requests: [{ user_service_id: "1" }] });
    assert.equal((await loadPrivacyScore(supabase, "u")).score, 100);
});

test("every screen uses the same words for a score", () => {
    assert.deepEqual([0, 49, 50, 74, 75, 100].map(scoreLevel), ["At risk", "At risk", "Fair", "Fair", "Good", "Good"]);
});

test("nothing in the app reads the old saved scores", async () => {
    const root = new URL("../app/", import.meta.url);
    for (const file of await readdir(root, { recursive: true })) {
        if (!/\.tsx?$/.test(file)) continue;
        assert.doesNotMatch(await readFile(new URL(encodeURI(file), root), "utf8"), /user_security_scores|vulnerability_score/, file);
    }
});

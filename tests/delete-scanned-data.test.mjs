// "Delete All Scanned Data" (beta bug list item 8): one transaction that removes every scan-derived table
// the dialog promises, and a dialog that says exactly what's deleted and what's kept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const { SCANNED_TABLES, DELETED_ITEMS, KEPT_ITEMS } = await import("../lib/scanned-data.ts");

const migrationFile = readdirSync(new URL("../supabase/migrations/", import.meta.url)).find((f) => f.endsWith("_delete_scanned_data.sql"));
const sql = migrationFile ? readFileSync(new URL(`../supabase/migrations/${migrationFile}`, import.meta.url), "utf8") : null;

test("the database function deletes every listed table for that user, in one function", { skip: !sql && "migration file not present (git-ignored)" }, () => {
    for (const table of SCANNED_TABLES) {
        assert.match(sql, new RegExp(`delete from ${table} where user_id = p_user_id;`), table);
    }
    // Previously missed: these left scan results behind
    for (const table of ["subscription_price_changes", "user_new_account_alerts", "user_security_scores", "ghost_reports", "sweep_metrics", "user_notifications", "shadow_scans", "value_feedback"]) {
        assert.ok(SCANNED_TABLES.includes(table), table);
    }
    // Only the server can call it
    assert.match(sql, /revoke all on function public\.delete_scanned_data\(uuid\) from public, anon, authenticated/);
    // Breach status resets, so it doesn't claim "checked, 0 breaches"
    assert.match(sql, /last_breach_check_at = null/);
});

test("the route uses the transactional function, not separate deletes", () => {
    const route = readFileSync(new URL("../app/api/delete_sweep_data/route.ts", import.meta.url), "utf8");
    assert.match(route, /rpc\("delete_scanned_data"/);
    assert.doesNotMatch(route, /\.from\("[a-z_]+"\)\s*\.delete\(\)/);
    // Report files and cached analysis (which holds gift card codes) go too
    assert.match(route, /storage\.from\(REPORTS_BUCKET\)/);
    assert.match(route, /value-ai/);
});

test("the dialog says what's deleted and what's kept, with how long", () => {
    assert.ok(DELETED_ITEMS.length >= 5);
    assert.ok(DELETED_ITEMS.some((d) => /deletion requests/i.test(d)), "says deletion requests go too");
    for (const k of KEPT_ITEMS) {
        assert.ok(k.what && k.howLong, JSON.stringify(k));
    }
    assert.ok(KEPT_ITEMS.some((k) => /scans you've used/.test(k.what)), "says a free scan isn't reset");
});

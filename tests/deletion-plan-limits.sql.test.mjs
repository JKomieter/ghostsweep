// The free plan's monthly deletion request limit (claim_deletion_sends in
// supabase/migrations/20261218000001_deletion_requests_v2.sql) against a real, throwaway Postgres cluster.
// Needs the Postgres server binaries (initdb, pg_ctl, psql) on PATH, or PG_BIN; skips otherwise.
// Never touches any real database.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS = ["20261218000000_deletion_status_values.sql", "20261218000001_deletion_requests_v2.sql"];
const bin = (name) => (process.env.PG_BIN ? join(process.env.PG_BIN, name) : name);
const hasPostgres = spawnSync(bin("initdb"), ["--version"]).status === 0;
// supabase/migrations is git-ignored (*.sql), so a fresh checkout may not have the files
const hasMigrations = MIGRATIONS.every((f) => existsSync(join(ROOT, "supabase/migrations", f)));
const skipReason = !hasPostgres ? "Postgres binaries not found (set PG_BIN)" : !hasMigrations ? "migration files not present (supabase/migrations is git-ignored)" : false;

let dir;
const PORT = String(56000 + Math.floor(Math.random() * 1000));
const env = { ...process.env, PGOPTIONS: "-c client_min_messages=warning" };
const psqlArgs = () => ["-h", dir, "-p", PORT, "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAtX"];

function sql(query) {
    return execFileSync(bin("psql"), [...psqlArgs(), "-c", query], { encoding: "utf8", env, stdio: ["ignore", "pipe", "pipe"] }).trim();
}
/** Runs each statement as its own -c in one session (psql prints every result), without blocking. */
function sqlAsync(...statements) {
    return new Promise((resolve, reject) => {
        const p = spawn(bin("psql"), [...psqlArgs(), ...statements.flatMap((q) => ["-c", q])], { env });
        let out = "";
        p.stdout.on("data", (d) => (out += d));
        p.on("close", (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(`psql exited ${code}`))));
    });
}

// The parts of Supabase and of today's schema the migration builds on
const FIXTURE = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create type public.deletion_status as enum ('drafted','sent','received','needs_verification','in_progress','completed','failed','expired');
create table public.deletion_requests (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    user_service_id uuid not null,
    status public.deletion_status default 'drafted',
    last_reply_snippet text,
    unique (user_id, user_service_id)
);
create table public.deletion_profiles (id bigserial primary key, user_id uuid not null, country text, full_name text);
`;

const FREE = "00000000-0000-0000-0000-0000000000f1";
const PAID = "00000000-0000-0000-0000-0000000000f2";
const OTHER = "00000000-0000-0000-0000-0000000000f3";
const MONTH = "2026-12-01T00:00:00Z";

const claim = (user, count, limit) =>
    sql(`select count(*) from public.claim_deletion_sends('${user}', ${count}, ${limit === null ? "null" : limit}, '${MONTH}')`);
const used = (user) => Number(sql(`select count(*) from public.deletion_request_sends where user_id = '${user}' and kind = 'initial'`));
const reset = () => sql("truncate public.deletion_request_sends cascade");

before(() => {
    if (skipReason) return;
    dir = mkdtempSync(join(tmpdir(), "deletion-limits-pg-"));
    execFileSync(bin("initdb"), ["-D", join(dir, "data"), "-U", "postgres", "--auth=trust"], { stdio: "ignore" });
    execFileSync(bin("pg_ctl"), ["-D", join(dir, "data"), "-o", `-p ${PORT} -k ${dir} -c listen_addresses=''`, "-w", "start"], { stdio: "ignore" });
    sql(FIXTURE);
    sql(`insert into auth.users (id) values ('${FREE}'), ('${PAID}'), ('${OTHER}')`);
    for (const f of MIGRATIONS) {
        execFileSync(bin("psql"), [...psqlArgs(), "-f", join(ROOT, "supabase/migrations", f)], { encoding: "utf8", env });
    }
});

after(() => {
    if (!dir) return;
    spawnSync(bin("pg_ctl"), ["-D", join(dir, "data"), "-m", "immediate", "stop"], { stdio: "ignore" });
    rmSync(dir, { recursive: true, force: true });
});

test("migrations apply twice (idempotent) and add the new statuses", { skip: skipReason }, () => {
    for (const f of MIGRATIONS) {
        execFileSync(bin("psql"), [...psqlArgs(), "-f", join(ROOT, "supabase/migrations", f)], { encoding: "utf8", env });
    }
    const values = sql("select string_agg(e::text, ',') from unnest(enum_range(null::public.deletion_status)) e");
    for (const v of ["queued", "refused", "no_reply"]) assert.ok(values.split(",").includes(v), v);
    assert.equal(sql("select enabled from public.feature_flags where key = 'deletion_requests_v2'"), "f");
});

test("free plan: 3 a month, all or nothing", { skip: skipReason }, () => {
    reset();
    assert.equal(claim(FREE, 2, 3), "2");
    assert.equal(claim(FREE, 2, 3), "0"); // 2 + 2 > 3: nothing taken
    assert.equal(used(FREE), 2);
    assert.equal(claim(FREE, 1, 3), "1");
    assert.equal(claim(FREE, 1, 3), "0");
    assert.equal(used(FREE), 3);
});

test("last month's sends and follow-ups don't count", { skip: skipReason }, () => {
    reset();
    sql(`insert into public.deletion_request_sends (user_id, kind, created_at) values
        ('${FREE}', 'initial', '2026-11-30T23:59:59Z'), ('${FREE}', 'initial', '2026-11-15T00:00:00Z'),
        ('${FREE}', 'follow_up', '2026-12-05T00:00:00Z'), ('${FREE}', 'follow_up', '2026-12-06T00:00:00Z')`);
    assert.equal(claim(FREE, 3, 3), "3");
});

test("paid plans are unlimited, and users don't share an allowance", { skip: skipReason }, () => {
    reset();
    assert.equal(claim(PAID, 25, null), "25");
    assert.equal(claim(PAID, 25, null), "25");
    assert.equal(claim(OTHER, 3, 3), "3");
});

test("two claims at once can't get past the limit", { skip: skipReason }, async () => {
    reset();
    // Each claim holds its transaction open, so they overlap; the per-user lock makes the second wait
    const slow = (n) =>
        sqlAsync("begin", `select count(*) from public.claim_deletion_sends('${FREE}', ${n}, 3, '${MONTH}')`, "select pg_sleep(0.3)", "commit");
    const results = await Promise.all([slow(2), slow(2), slow(2)]);
    const granted = results.map((r) => Number(r.split("\n").find((line) => line.trim() !== "")));
    assert.deepEqual(granted.sort(), [0, 0, 2]);
    assert.equal(used(FREE), 2);
});

test("bad input claims nothing", { skip: skipReason }, () => {
    reset();
    assert.equal(claim(FREE, 0, 3), "0");
    assert.equal(sql(`select count(*) from public.claim_deletion_sends(null, 1, 3, '${MONTH}')`), "0");
});

test("only the service role can claim", { skip: skipReason }, () => {
    const grants = sql(
        "select string_agg(grantee, ',' order by grantee) from information_schema.routine_privileges where routine_name = 'claim_deletion_sends' and grantee in ('anon','authenticated','service_role','PUBLIC')",
    );
    assert.equal(grants, "service_role");
});

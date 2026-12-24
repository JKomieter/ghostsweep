// Tests the email gate's SQL (supabase/migrations/20261213000000_email_gate.sql) against a real,
// throwaway Postgres cluster. Needs the Postgres server binaries (initdb, pg_ctl, psql) on PATH, or
// PG_BIN pointing at their directory; skips otherwise. Never touches any real database.
//
//   npm test

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const bin = (name) => (process.env.PG_BIN ? join(process.env.PG_BIN, name) : name);
const hasPostgres = spawnSync(bin("initdb"), ["--version"]).status === 0;
// supabase/migrations is git-ignored (*.sql), so a fresh checkout may not have the files.
const hasMigrations = ["20261126000000_email_preferences.sql", "20261213000000_email_gate.sql", "20261224010000_minimal_email_cadence.sql"]
    .every((f) => existsSync(join(dirname(fileURLToPath(import.meta.url)), "..", "supabase/migrations", f)));
const skipReason = !hasPostgres ? "Postgres binaries not found (set PG_BIN)" : !hasMigrations ? "migration files not present (supabase/migrations is git-ignored)" : false;

let dir;
const PORT = String(55000 + Math.floor(Math.random() * 1000));
const env = { ...process.env, PGOPTIONS: "-c client_min_messages=warning" };

function sql(query) {
    return execFileSync(bin("psql"), ["-h", dir, "-p", PORT, "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAtX", "-c", query], {
        encoding: "utf8", env, stdio: ["ignore", "pipe", "pipe"],
    }).trim();
}
function sqlFile(path) {
    execFileSync(bin("psql"), ["-h", dir, "-p", PORT, "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qX", "-f", path], { encoding: "utf8", env });
}

// Supabase's pieces the migrations rely on
const FIXTURE = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key, email text, deleted_at timestamptz, created_at timestamptz default now());
create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table public.non_subscribers (id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), email text);
create table public.shadow_profiles (id uuid primary key default gen_random_uuid(), user_id uuid, site_name text);
`;

const U = {
    alice: "00000000-0000-0000-0000-00000000000a",
    bob: "00000000-0000-0000-0000-00000000000b",
    gone: "00000000-0000-0000-0000-00000000000c",
    newbie: "00000000-0000-0000-0000-00000000000d",
};

function gate(userId, email, category, type = "test", dedupe = null, claim = true) {
    const q = (v) => (v === null ? "null" : `'${v}'`);
    const out = sql(`select public.email_gate(${q(userId)}::uuid, ${q(email)}, '${category}', '${type}', ${q(dedupe)}, ${claim})`);
    return JSON.parse(out);
}
/** Gate + mark sent, like a real send */
function send(userId, email, category, type = "test", dedupe = null) {
    const r = gate(userId, email, category, type, dedupe);
    if (r.allowed) sql(`select public.email_gate_finish('${r.log_id}', true, 'provider-id')`);
    return r;
}
const reset = () =>
    sql(`truncate public.email_send_log, public.email_suppressions, public.email_preferences, public.non_subscribers;
         delete from auth.users;
         insert into auth.users (id, email, created_at) values ('${U.alice}', 'alice@example.com', '2026-06-01'), ('${U.bob}', 'Bob@Example.com', '2026-06-01');`);

before(() => {
    if (skipReason) return;
    dir = mkdtempSync(join(tmpdir(), "email-gate-pg-"));
    execFileSync(bin("initdb"), ["-D", join(dir, "data"), "-U", "postgres", "--auth=trust"], { stdio: "ignore" });
    execFileSync(bin("pg_ctl"), ["-D", join(dir, "data"), "-o", `-p ${PORT} -k ${dir} -c listen_addresses=''`, "-w", "start"], { stdio: "ignore" });
    sql(FIXTURE);
    sqlFile(join(ROOT, "supabase/migrations/20261126000000_email_preferences.sql"));
    sqlFile(join(ROOT, "supabase/migrations/20261213000000_email_gate.sql"));
    sqlFile(join(ROOT, "supabase/migrations/20261224010000_minimal_email_cadence.sql"));
});

after(() => {
    if (!dir) return;
    spawnSync(bin("pg_ctl"), ["-D", join(dir, "data"), "-m", "immediate", "stop"], { stdio: "ignore" });
    rmSync(dir, { recursive: true, force: true });
});

const t = (name, fn) => test(name, { skip: skipReason }, () => {
    reset();
    fn();
});

t("a subscribed user gets every category", () => {
    for (const c of ["essential", "alert", "notification", "digest", "marketing"]) {
        assert.equal(gate(U.alice, "alice@example.com", c, "t", null, false).allowed, true, c);
    }
});

t("unsubscribe-all: no non-essential email of any kind, essential still sends", () => {
    sql(`select public.email_unsubscribe_all('${U.alice}', null, 'test')`);
    for (const c of ["alert", "notification", "digest", "marketing"]) {
        const r = gate(U.alice, "alice@example.com", c);
        assert.equal(r.allowed, false, c);
        assert.match(r.reason, /^opted_out:/);
    }
    assert.equal(send(U.alice, "alice@example.com", "essential").allowed, true);
    assert.equal(sql(`select reason from public.email_suppressions where email = 'alice@example.com'`), "unsubscribed");
});

t("a suppressed address gets no non-essential email even with no preference row", () => {
    sql(`insert into public.email_suppressions (email, reason) values ('alice@example.com', 'bounced')`);
    for (const c of ["alert", "notification", "digest", "marketing"]) {
        assert.equal(gate(U.alice, "alice@example.com", c).reason, "suppressed:bounced", c);
    }
    assert.equal(gate(U.alice, "alice@example.com", "essential").allowed, true);
});

t("legacy non_subscribers rows still block, case-insensitively", () => {
    sql(`insert into public.non_subscribers (email) values ('BOB@example.COM ')`);
    assert.equal(gate(U.bob, "bob@example.com", "digest").reason, "suppressed:unsubscribed");
    assert.equal(gate(null, "Bob@Example.com", "notification").reason, "suppressed:unsubscribed");
});

t("each category follows its own preference", () => {
    sql(`select public.email_set_preferences('${U.alice}', null, null, null, false)`); // marketing off
    assert.equal(gate(U.alice, "alice@example.com", "marketing", "t", null, false).reason, "opted_out:marketing");
    assert.equal(gate(U.alice, "alice@example.com", "digest", "t", null, false).allowed, true);
    sql(`select public.email_set_preferences('${U.alice}', null, false, null, null)`); // instant alerts off
    assert.equal(gate(U.alice, "alice@example.com", "alert", "t", null, false).reason, "opted_out:instant_alerts");
    assert.equal(gate(U.alice, "alice@example.com", "notification", "t", null, false).allowed, true);
    sql(`select public.email_set_preferences('${U.alice}', false, null, null, null)`); // all notifications off
    assert.equal(gate(U.alice, "alice@example.com", "notification", "t", null, false).reason, "opted_out:notifications");
    sql(`select public.email_set_preferences('${U.alice}', null, null, false, null)`);
    assert.equal(gate(U.alice, "alice@example.com", "digest", "t", null, false).reason, "opted_out:digest");
});

t("turning a category back on lifts unsubscribe-all, but not a bounce", () => {
    sql(`select public.email_unsubscribe_all('${U.alice}', null, 'test')`);
    sql(`select public.email_set_preferences('${U.alice}', null, null, true, null)`);
    assert.equal(gate(U.alice, "alice@example.com", "digest", "t", null, false).allowed, true);
    assert.equal(gate(U.alice, "alice@example.com", "marketing", "t", null, false).reason, "opted_out:marketing");

    sql(`insert into public.email_suppressions (email, reason) values ('bob@example.com', 'complained')`);
    sql(`select public.email_set_preferences('${U.bob}', true, true, true, true)`);
    assert.equal(gate(U.bob, "bob@example.com", "digest", "t", null, false).reason, "suppressed:complained");
});

t("deleted users get nothing, not even essential email", () => {
    sql(`delete from auth.users where id = '${U.alice}'`);
    for (const c of ["essential", "alert", "notification", "digest", "marketing"]) {
        assert.equal(gate(U.alice, "alice@example.com", c).reason, "user_deleted", c);
    }
    // The address is suppressed for non-essential email whatever path sends to it
    assert.equal(sql(`select reason from public.email_suppressions where email = 'alice@example.com'`), "deleted");
    assert.equal(gate(null, "alice@example.com", "notification").reason, "suppressed:deleted");
    // Soft-deleted users too
    sql(`update auth.users set deleted_at = now() where id = '${U.bob}'`);
    assert.equal(gate(U.bob, "bob@example.com", "essential").reason, "user_deleted");
});

t("signing up again lifts only the 'deleted' suppression", () => {
    sql(`delete from auth.users where id = '${U.alice}'`);
    sql(`insert into auth.users (id, email, created_at) values ('${U.gone}', 'alice@example.com', '2026-06-01')`);
    assert.equal(sql(`select count(*) from public.email_suppressions where email = 'alice@example.com'`), "0");
    assert.equal(gate(U.gone, "alice@example.com", "digest", "t", null, false).allowed, true);
});

t("only the account's own address can be emailed", () => {
    assert.equal(gate(U.alice, "someone-else@example.com", "essential").reason, "not_account_address");
    assert.equal(gate(U.bob, "bob@example.com", "essential", "t", null, false).allowed, true); // case-insensitive
});

t("marketing never goes to someone without an account", () => {
    assert.equal(gate(null, "stranger@example.com", "marketing").reason, "no_consent");
    assert.equal(gate(null, "stranger@example.com", "notification", "t", null, false).allowed, true);
});

t("frequency cap: 1 non-essential a week", () => {
    const r = send(U.alice, "alice@example.com", "digest");
    assert.equal(r.allowed, true);
    sql(`update public.email_send_log set created_at = now() - interval '6 days' where id = '${r.log_id}'`);
    for (const c of ["notification", "digest", "marketing"]) {
        assert.equal(gate(U.alice, "alice@example.com", c, "t", null, false).allowed, true, "the dry check doesn't apply the cap");
        assert.equal(gate(U.alice, "alice@example.com", c).reason, "cap:weekly", c);
    }
    // Essential email is exempt and doesn't count
    assert.equal(send(U.alice, "alice@example.com", "essential").allowed, true);
    assert.equal(send(U.bob, "bob@example.com", "marketing").allowed, true); // per person
    sql(`update public.email_send_log set created_at = created_at - interval '2 days' where id = '${r.log_id}'`); // a week on
    assert.equal(send(U.alice, "alice@example.com", "notification").allowed, true);
});

t("breach alerts are never held back by the cap, but they use up the week", () => {
    assert.equal(send(U.alice, "alice@example.com", "marketing").allowed, true);
    assert.equal(send(U.alice, "alice@example.com", "alert", "breach-alert").allowed, true);
    assert.equal(send(U.alice, "alice@example.com", "alert", "breach-alert").allowed, true);
    assert.equal(send(U.bob, "bob@example.com", "alert", "breach-alert").allowed, true);
    assert.equal(gate(U.bob, "bob@example.com", "marketing").reason, "cap:weekly");
});

t("the cap follows the person across user-addressed and address-only sends", () => {
    assert.equal(send(null, "ALICE@example.com", "notification").allowed, true);
    assert.equal(gate(U.alice, "alice@example.com", "digest").reason, "cap:weekly");
});

t("marketing is opt-in for new accounts", () => {
    sql(`insert into auth.users (id, email, created_at) values ('${U.newbie}', 'new@example.com', '2026-12-24 09:00+00')`);
    assert.equal(gate(U.newbie, "new@example.com", "marketing", "t", null, false).reason, "no_consent", "no preference row");
    sql(`select public.email_set_preferences('${U.newbie}', null, false, null, null)`); // unrelated change
    assert.equal(gate(U.newbie, "new@example.com", "marketing", "t", null, false).reason, "no_consent", "row, but never opted in");
    for (const c of ["essential", "alert", "notification", "digest"]) {
        assert.equal(gate(U.newbie, "new@example.com", c, "t", null, false).reason === "no_consent", false, c);
    }
    sql(`select public.email_set_preferences('${U.newbie}', null, null, null, true)`);
    assert.equal(gate(U.newbie, "new@example.com", "marketing", "t", null, false).allowed, true, "opted in");
    sql(`select public.email_set_preferences('${U.newbie}', null, null, null, false)`);
    assert.equal(gate(U.newbie, "new@example.com", "marketing", "t", null, false).reason, "opted_out:marketing");
    assert.equal(sql(`select marketing_opt_in_at is null from public.email_preferences where user_id = '${U.newbie}'`), "t");
});

t("existing accounts keep marketing until they turn it off", () => {
    assert.equal(gate(U.alice, "alice@example.com", "marketing", "t", null, false).allowed, true);
    sql(`select public.email_set_preferences('${U.alice}', null, null, null, false)`);
    assert.equal(gate(U.alice, "alice@example.com", "marketing", "t", null, false).reason, "opted_out:marketing");
});

t("a failed send frees its slot; blocked attempts don't use one", () => {
    const r = gate(U.alice, "alice@example.com", "digest");
    sql(`select public.email_gate_finish('${r.log_id}', false, null, 'provider down')`);
    assert.equal(gate(U.alice, "alice@example.com", "digest", "t", null, false).allowed, true);
    sql(`select public.email_set_preferences('${U.bob}', null, null, null, false)`);
    gate(U.bob, "bob@example.com", "marketing"); // blocked
    assert.equal(send(U.bob, "bob@example.com", "digest").allowed, true);
});

t("the same logical email is only sent once", () => {
    assert.equal(send(U.alice, "alice@example.com", "essential", "scan-complete", "scan-complete:1").allowed, true);
    assert.equal(gate(U.alice, "alice@example.com", "essential", "scan-complete", "scan-complete:1").reason, "duplicate");
});

t("every attempt is logged without the address", () => {
    send(U.alice, "alice@example.com", "essential");
    gate(null, "stranger@example.com", "marketing");
    assert.equal(sql(`select count(*) from public.email_send_log`), "2");
    assert.equal(sql(`select count(*) from public.email_send_log where recipient_hash like '%@%'`), "0");
    assert.equal(sql(`select status || ':' || reason from public.email_send_log where status = 'blocked'`), "blocked:no_consent");
});

t("unknown categories are rejected", () => {
    assert.throws(() => gate(U.alice, "alice@example.com", "promo"));
});

t("only the service role can call the gate", () => {
    assert.equal(sql(`select has_function_privilege('authenticated', 'public.email_gate(uuid,text,text,text,text,boolean)', 'execute')`), "f");
    assert.equal(sql(`select has_function_privilege('anon', 'public.email_unsubscribe_all(uuid,text,text)', 'execute')`), "f");
    assert.equal(sql(`select has_function_privilege('service_role', 'public.email_gate(uuid,text,text,text,text,boolean)', 'execute')`), "t");
});

// Keep the fixture honest: the migration file is what's under test
test("migration file is the one under test", { skip: !hasMigrations && "migration files not present" }, () => {
    assert.match(readFileSync(join(ROOT, "supabase/migrations/20261213000000_email_gate.sql"), "utf8"), /create or replace function public\.email_gate\(/);
    const cadence = readFileSync(join(ROOT, "supabase/migrations/20261224010000_minimal_email_cadence.sql"), "utf8");
    assert.match(cadence, /create or replace function public\.email_gate\(/);
    // The opt-in date matches the web app's (lib/email/marketing-consent.ts)
    assert.match(cadence, /timestamptz '2026-12-24 00:00:00\+00'/);
    assert.match(readFileSync(join(ROOT, "lib/email/marketing-consent.ts"), "utf8"), /new Date\("2026-12-24T00:00:00Z"\)/);
});

// blog_posts.views existed but nothing ever wrote to it. A view is one real reader on the live site.
// The SQL runs in a throwaway Postgres (skipped without the server binaries, or without the git-ignored migration).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

Object.assign(process.env, {
    UPSTASH_REDIS_REST_URL: "https://redis.test", UPSTASH_REDIS_REST_TOKEN: "t",
    NEXT_PUBLIC_SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "k",
});
const { parseSlug } = await import("../lib/blog-views.ts");
const { POST } = await import("../app/api/blog_views/route.ts");

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

/** Posts a view and returns the database calls it made. `remaining` is what the rate limiter has left. */
async function view({ body = { slug: "a-post" }, agent = CHROME, env = "production", remaining = 29 } = {}) {
    const calls = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
        const url = String(input?.url ?? input);
        if (url.startsWith("https://redis.test")) {
            const reply = { result: [remaining, 30] };
            return Response.json(/pipeline|multi-exec/.test(url) ? JSON.parse(init.body).map(() => reply) : reply);
        }
        calls.push([url, JSON.parse(init.body)]);
        return new Response(null, { status: 204 });
    };
    process.env.VERCEL_ENV = env;
    try {
        const res = await POST(new Request("https://www.ghostsweep.com/api/blog_views", {
            method: "POST", headers: { "user-agent": agent }, body: typeof body === "string" ? body : JSON.stringify(body),
        }));
        assert.equal(res.status, 204);
        return calls;
    } finally {
        globalThis.fetch = realFetch;
        delete process.env.VERCEL_ENV;
    }
}

test("a reader on the live site adds one view", async () => {
    assert.deepEqual(await view(), [["https://db.test/rest/v1/rpc/record_blog_view", { p_slug: "a-post" }]]);
});

test("bots, preview and local builds, bad input and too many views in an hour don't count", async () => {
    assert.deepEqual(await view({ agent: GOOGLEBOT }), []);
    assert.deepEqual(await view({ env: "preview" }), []);
    assert.deepEqual(await view({ env: "" }), []);
    assert.deepEqual(await view({ body: "not json" }), []);
    assert.deepEqual(await view({ body: { slug: "../x" } }), []);
    assert.deepEqual(await view({ remaining: -1 }), []);
});

test("only slugs are accepted", () => {
    assert.equal(parseSlug({ slug: "2026-guide-ccpa-right-to-be-forgotten" }), "2026-guide-ccpa-right-to-be-forgotten");
    for (const bad of [null, {}, { slug: 1 }, { slug: "" }, { slug: "A b" }, { slug: "a".repeat(201) }]) assert.equal(parseSlug(bad), null);
});

test("every article page has the counter", () => {
    assert.match(readFileSync(new URL("../app/(home)/blogs/[slug]/page.tsx", import.meta.url), "utf8"), /<BlogViewCounter slug=\{slug\} \/>/);
});

const MIGRATION = fileURLToPath(new URL("../supabase/migrations/20261226000000_blog_view_counts.sql", import.meta.url));
const bin = (name) => (process.env.PG_BIN ? join(process.env.PG_BIN, name) : name);
const skip = spawnSync(bin("initdb"), ["--version"]).status !== 0 ? "Postgres binaries not found (set PG_BIN)"
    : !existsSync(MIGRATION) ? "migration file not present (supabase/migrations is git-ignored)" : false;

test("the SQL counts published articles, keeps updated_at, and is closed to visitors", { skip }, () => {
    const dir = mkdtempSync(join(tmpdir(), "blog-views-pg-"));
    const port = String(56000 + Math.floor(Math.random() * 1000));
    const psql = (...args) => execFileSync(bin("psql"), ["-h", dir, "-p", port, "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAtX", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    const sql = (q) => psql("-c", q);
    try {
        execFileSync(bin("initdb"), ["-D", join(dir, "data"), "-U", "postgres", "--auth=trust"], { stdio: "ignore" });
        execFileSync(bin("pg_ctl"), ["-D", join(dir, "data"), "-o", `-p ${port} -k ${dir} -c listen_addresses=''`, "-w", "start"], { stdio: "ignore" });
        sql(`create role anon; create role authenticated; create role service_role bypassrls;
             create table public.blog_posts (slug text primary key, status text, views integer, updated_at timestamptz);
             grant all on public.blog_posts to service_role;
             insert into public.blog_posts values ('live', 'published', null, '2026-01-01Z'), ('draft', 'draft', null, '2026-01-01Z')`);
        psql("-f", MIGRATION);
        for (const slug of ["live", "live", "draft", "missing"]) sql(`set role service_role; select public.record_blog_view('${slug}')`);
        assert.equal(sql("select string_agg(slug || '=' || views, ',' order by slug) from public.blog_posts"), "draft=0,live=2");
        assert.equal(sql("select count(*) from public.blog_posts where updated_at = '2026-01-01Z'"), "2");
        for (const role of ["anon", "authenticated"]) {
            assert.throws(() => sql(`set role ${role}; select public.record_blog_view('live')`), /permission denied/);
        }
    } finally {
        spawnSync(bin("pg_ctl"), ["-D", join(dir, "data"), "-m", "immediate", "stop"], { stdio: "ignore" });
        rmSync(dir, { recursive: true, force: true });
    }
});

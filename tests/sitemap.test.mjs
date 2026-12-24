// Sitemap lastmod reflects real content changes only: never the build time.
import { test } from "node:test";
import assert from "node:assert/strict";

const { buildSitemap, postLastModified } = await import("../lib/sitemap-entries.ts");

const posts = [
    { slug: "edited", published_at: "2026-11-01T00:00:00Z", updated_at: "2026-12-10T00:00:00Z" },
    { slug: "untouched", published_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" },
    { slug: "no-dates", published_at: null, updated_at: null },
];

test("static pages have no lastmod, except /blogs which uses its newest post", () => {
    const map = buildSitemap(posts);
    for (const e of map.filter((e) => !e.url.includes("/blogs"))) assert.equal(e.lastModified, undefined, e.url);
    const blogs = map.find((e) => e.url === "https://www.ghostsweep.com/blogs");
    assert.equal(blogs.lastModified.toISOString(), "2026-12-10T00:00:00.000Z");
});

test("posts use their last edit, or publish date, or nothing", () => {
    assert.equal(postLastModified(posts[0]).toISOString(), "2026-12-10T00:00:00.000Z");
    assert.equal(postLastModified(posts[1]).toISOString(), "2026-12-01T00:00:00.000Z");
    assert.equal(postLastModified(posts[2]), undefined);
    assert.equal(postLastModified({ slug: "x", published_at: "2026-12-05T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" }).toISOString(), "2026-12-05T00:00:00.000Z");
});

test("with no posts, nothing has a lastmod", () => {
    assert.ok(buildSitemap([]).every((e) => e.lastModified === undefined));
});

test("pages that need a login aren't listed; /pricing is", () => {
    const urls = buildSitemap([]).map((e) => e.url);
    assert.ok(!urls.some((u) => u.includes("/support/report") || u.includes("/dashboard")));
    assert.ok(urls.includes("https://www.ghostsweep.com/pricing"));
});

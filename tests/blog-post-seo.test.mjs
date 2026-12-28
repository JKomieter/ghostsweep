// Blog post SEO: one h1 per page, BlogPosting JSON-LD with a named author, and dateModified only when
// the post has a real edit date.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const { blogPostingSchema, BLOG_AUTHOR } = await import("../lib/blog-schema.ts");

const post = {
    id: "1", slug: "find-old-accounts", title: "Find old accounts", excerpt: "How to find them.", category: "Guides",
    cover_image_url: "https://example.com/cover.png", reading_time: 5, content_md: "# Intro",
    published_at: "2026-11-01T10:00:00Z", updated_at: "2026-12-10T09:00:00Z",
};

test("BlogPosting has every required field and the named author", () => {
    const s = blogPostingSchema(post);
    assert.equal(s["@type"], "BlogPosting");
    assert.equal(s.headline, "Find old accounts");
    assert.equal(s.description, "How to find them.");
    assert.equal(s.image, "https://example.com/cover.png");
    assert.equal(s.datePublished, "2026-11-01T10:00:00.000Z");
    assert.equal(s.dateModified, "2026-12-10T09:00:00.000Z");
    assert.deepEqual(s.mainEntityOfPage, { "@type": "WebPage", "@id": "https://www.ghostsweep.com/blogs/find-old-accounts" });
    assert.deepEqual(s.author, { "@type": "Person", name: "Joel Komieter", url: "https://www.ghostsweep.com/about" });
    assert.equal(s.publisher["@type"], "Organization");
    assert.deepEqual(JSON.parse(JSON.stringify(s)).author, s.author);
});

test("dateModified is left out without a real edit date", () => {
    assert.equal("dateModified" in JSON.parse(JSON.stringify(blogPostingSchema({ ...post, updated_at: null }))), false);
    assert.equal(blogPostingSchema({ ...post, updated_at: "2026-10-01T00:00:00Z" }).dateModified, undefined);
});

test("posts show a visible byline matching the schema author", () => {
    const src = read("app/(home)/blogs/[slug]/page.tsx");
    assert.equal(BLOG_AUTHOR.name, "Joel Komieter");
    assert.match(src, /href="\/about" rel="author"/);
    assert.match(src, /\{BLOG_AUTHOR\.name\}/);
});

test("only the post title is an h1", () => {
    const src = read("app/(home)/blogs/[slug]/page.tsx");
    assert.equal((src.match(/<h1\b/g) || []).length, 1);
    assert.equal((read("app/(home)/blogs/loading.tsx").match(/<h1\b/g) || []).length, 0);
    assert.equal((read("app/(home)/blogs/page.tsx").match(/<h1\b/g) || []).length, 1);
});

test("the Blog schema is on the index only, not on every post", () => {
    assert.doesNotMatch(read("app/(home)/blogs/layout.tsx"), /ld\+json/);
    assert.match(read("app/(home)/blogs/page.tsx"), /"@type": "Blog"/);
});

test("tables in a post are styled, and scroll on their own when too wide for a phone", () => {
    const page = read("app/(home)/blogs/[slug]/page.tsx");
    assert.match(page, /table: \(props\) => \(\s*<div className="[^"]*scroll-hint-x[^"]*overflow-x-auto/);
    assert.match(read("app/globals.css"), /\.scroll-hint-x \{/);
    for (const cell of ["th", "td"]) assert.match(page, new RegExp(`${cell}: \\(props\\) => \\(\\s*<${cell}\\s+className="[^"]*px-3`), cell);
});

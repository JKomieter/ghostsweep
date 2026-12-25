// The homepage shows hand-picked posts, not the newest ones.
import { test } from "node:test";
import assert from "node:assert/strict";

const { FEATURED_POST_SLUGS, pickFeatured } = await import("../lib/featured-posts.ts");
const posts = (...slugs) => slugs.map((slug) => ({ slug }));
const slugs = (list) => list.map((p) => p.slug);
const [a, b, c] = FEATURED_POST_SLUGS;

test("featured posts keep the list's order, whatever order the database returns", () => {
    assert.deepEqual(slugs(pickFeatured(posts(c, a, b), posts("new-1", "new-2"), 3)), [a, b, c]);
});

test("an unpublished pick is replaced by the newest post, without repeats", () => {
    assert.deepEqual(slugs(pickFeatured(posts(c, a), posts(a, "new-1", "new-2"), 3)), [a, c, "new-1"]);
    assert.deepEqual(slugs(pickFeatured([], posts("new-1", "new-2"), 3)), ["new-1", "new-2"]);
});

test("three different posts are picked", () => {
    assert.equal(new Set(FEATURED_POST_SLUGS).size, 3);
});

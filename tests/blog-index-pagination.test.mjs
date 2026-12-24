// Every published post must be reachable from /blogs through plain links: each index page links to
// every other page, and pages 2+ have their own URL and self-referencing canonical.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../app/(home)/blogs/page.tsx", import.meta.url), "utf8");

test("the index links to every page number", () => {
    assert.match(src, /Array\.from\(\{ length: totalPages \}/);
    assert.match(src, /href=\{pageHref\(n\)\}/);
});

test("pages 2+ get their own URL and canonical", () => {
    assert.match(src, /`\/blogs\?page=\$\{page\}`/);
    assert.match(src, /canonical: `https:\/\/www\.ghostsweep\.com\$\{pageHref\(page\)\}`/);
});

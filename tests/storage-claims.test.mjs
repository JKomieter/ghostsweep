// The app keeps what a scan finds (subjects, short snippets, gift card codes), so the site must not say it stores nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

test("no public page claims that nothing from your email is stored", () => {
    const pages = readdirSync("app/(home)", { recursive: true }).filter((f) => f.endsWith(".tsx"));
    assert.ok(pages.length > 10);
    for (const f of pages) {
        assert.doesNotMatch(readFileSync(`app/(home)/${f}`, "utf8"), /zero-storage|raw email data is never\s+stored/i, f);
    }
});

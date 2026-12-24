// Public claims: the security page must not promise "zero-knowledge" storage (we store some data), and
// the unpublished inbox scan data study redirects permanently to the statistics post.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("the security page says minimal storage, not zero-knowledge", () => {
    const src = read("app/(home)/security/page.tsx");
    assert.doesNotMatch(src, /zero[- ]knowledge/i);
    assert.match(src, /minimal storage/);
});

test("the data study URL redirects permanently to the statistics post", () => {
    assert.match(read("next.config.ts"),
        /source: '\/blogs\/inbox-scan-data-study-2026', destination: '\/blogs\/forgotten-accounts-statistics-2026', permanent: true/);
});

test("the homepage and the public stats API don't show a gift card total from users' inboxes", () => {
    assert.doesNotMatch(read("app/(home)/_components/home-page-client.tsx"), /giftCardValue|in gift cards found/);
    assert.doesNotMatch(read("app/api/marketing/stats/route.ts"), /giftCardValue/);
});

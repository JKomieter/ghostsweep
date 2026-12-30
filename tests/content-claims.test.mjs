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

test("the two older account guides redirect permanently, in one step, to the guide that replaced them", () => {
    const src = read("next.config.ts");
    const catchAll = src.indexOf("source: '/home/:path*'");
    for (const slug of ["how-to-find-all-your-online-accounts", "how-to-find-every-online-account-you-have-ever-created"]) {
        for (const prefix of ["/home/blogs/", "/blogs/"]) {
            const at = src.indexOf(`source: '${prefix}${slug}', destination: '/blogs/find-accounts-linked-to-email-address', permanent: true`);
            assert.ok(at > -1, `${prefix}${slug} has no redirect`);
            assert.ok(at < catchAll, `${prefix}${slug} must come before the /home catch-all`);
        }
    }
});

test("the homepage and the public stats API don't show a gift card total from users' inboxes", () => {
    assert.doesNotMatch(read("app/(home)/_components/home-page-client.tsx"), /giftCardValue|in gift cards found/);
    assert.doesNotMatch(read("app/api/marketing/stats/route.ts"), /giftCardValue/);
});

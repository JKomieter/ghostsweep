// Which paths send a signed-out visitor to /login. Only private pages and non-public API routes do:
// marketing pages and unknown URLs must render (unknown URLs as a 404), not redirect to /login.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { requiresLogin } = await import("../utils/supabase/middleware.ts");

test("private pages need a login", () => {
    for (const p of ["/dashboard", "/dashboard/accounts", "/dashboard/accounts/123", "/dashboard/billing/success", "/support/report"]) {
        assert.equal(requiresLogin(p), true, p);
    }
});

test("public pages, the pricing page and unknown URLs don't", () => {
    for (const p of ["/", "/pricing", "/blogs", "/blogs/some-post", "/blog", "/blog/some-post", "/about", "/help",
        "/login", "/error", "/share", "/this-page-does-not-exist", "/dashboardx", "/support"]) {
        assert.equal(requiresLogin(p), false, p);
    }
});

test("the API stays closed unless listed as public", () => {
    for (const p of ["/api/dashboard/accounts", "/api/microsoft/oauth", "/api/marketing/live-feed", "/api/stripe/checkout_sessions", "/api/unknown"]) {
        assert.equal(requiresLogin(p), true, p);
    }
    for (const p of ["/api/auth/callback", "/api/auth/confirm", "/api/webhooks/stripe", "/api/marketing/stats", "/api/blog_views", "/api/og", "/api/unsubscribe/one-click"]) {
        assert.equal(requiresLogin(p), false, p);
    }
});

test("/blog redirects permanently to /blogs", () => {
    const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
    assert.match(config, /source: '\/blog', destination: '\/blogs', permanent: true/);
    assert.match(config, /source: '\/blog\/:slug', destination: '\/blogs\/:slug', permanent: true/);
});

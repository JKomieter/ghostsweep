// What people wonder right before giving access to their inbox is answered on that page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/(protected)/dashboard/connect/page.tsx", import.meta.url), "utf8");

test("the connect page links to what we read and keep, without leaving the page", () => {
    const link = /<a\s+href="\/inbox-access"[\s\S]*?>/.exec(page)?.[0] ?? "";
    assert.match(link, /target="_blank"/);
    assert.match(link, /rel="noopener"/);
});

test("it says who built it and how to stop, after the button and not before it", () => {
    assert.match(page, /Joel Komieter, founder/);
    assert.match(page, /disconnect it anytime in Settings/);
    assert.ok(page.indexOf("<ConnectActions") < page.indexOf("Joel Komieter, founder"));
});

// The founder photo was on another server, and disappeared from the homepage and About page without anyone noticing
test("the founder photo is ours, on every page that shows it, and carries no location", () => {
    const root = new URL("../", import.meta.url);
    const uses = { "app/(protected)/dashboard/connect/page.tsx": "founder.jpg", "app/(home)/_components/home-page-client.tsx": "founder-at-work.jpg", "app/about/page.tsx": "founder-at-work.jpg" };
    for (const [file, photo] of Object.entries(uses)) {
        const src = readFileSync(new URL(file, root), "utf8");
        assert.ok(src.includes(`src="/${photo}"`), file);
        assert.doesNotMatch(src, /t3\.storage\.dev/, file);
        assert.ok(!readFileSync(new URL(`public/${photo}`, root)).includes("Exif"), photo);
    }
});

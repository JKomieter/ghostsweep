// The slide-in menu stayed open when people clicked the page: its click-outside layer sat inside the header, and
// the header's blur (backdrop-filter) makes "fixed" mean "inside the header".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("the slide-in menu opens outside the blurred header", () => {
    assert.match(read("app/(protected)/dashboard/_components/app_header.tsx"), /backdrop-blur[\s\S]*<SlidingSidebar \/>/);
    const menu = read("app/(protected)/dashboard/_components/app_sidebar.tsx").split("export default function SlidingSidebar")[1];
    assert.match(menu, /<Sheet open=\{open\} onOpenChange=\{setOpen\}>/);
    assert.doesNotMatch(menu, /fixed inset-0/, "no hand-made backdrop inside the header");
    assert.match(read("components/ui/sheet.tsx"), /<SheetPortal>\s*<SheetOverlay \/>/);
});

test("choosing a page closes the menu", () => {
    assert.match(read("app/(protected)/dashboard/_components/app_sidebar.tsx"), /<NavLinks onNavigate=\{\(\) => setOpen\(false\)\} \/>/);
});

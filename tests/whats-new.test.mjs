// Most people scanned once and left: nothing in the app told them what changed, what was waiting on them,
// or that their free monthly scan had come back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { currentVisit, parseVisit, awayBucket } = await import("../lib/last-visit.ts");
const { calendarFile, firstReminder, googleCalendarUrl } = await import("../lib/scan-reminder.ts");
const { changesSince, expiringItems, foundBreaches, foundMoney, newSince, scanStatus, shouldOfferScan, shownWaiting, waitingRequests } = await import("../lib/whats-new.ts");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const NOW = new Date("2026-12-31T12:00:00Z");
const HOUR = 3_600_000, DAY = 24 * HOUR;
const ago = (days) => new Date(NOW.getTime() - days * DAY).toISOString();

test("a refresh is the same visit; coming back later counts from the last one", () => {
    const t = NOW.getTime();
    assert.deepEqual(currentVisit(null, t), { seen: t, previous: null, returned: false });
    assert.deepEqual(currentVisit({ seen: t - DAY, previous: null }, t), { seen: t, previous: t - DAY, returned: true });
    assert.deepEqual(currentVisit({ seen: t - HOUR, previous: t - 9 * DAY }, t), { seen: t, previous: t - 9 * DAY, returned: false });
    // A clock that was wrong doesn't hide everything
    assert.equal(currentVisit({ seen: t + DAY, previous: null }, t).previous, null);
});

test("damaged storage is treated as a first visit", () => {
    for (const raw of [null, "", "{", "null", "5", '{"seen":"x","previous":null}', '{"seen":1}']) assert.equal(parseVisit(raw), null);
    assert.deepEqual(parseVisit('{"seen":2,"previous":1}'), { seen: 2, previous: 1 });
});

test("time away is reported as a rough label", () => {
    const t = NOW.getTime();
    assert.deepEqual([1, 3, 10, 45].map((d) => awayBucket(t - d * DAY, t)), ["1 day", "2-6 days", "7-29 days", "30+ days"]);
});

test("the first scan's own results aren't new", () => {
    const first = ago(10);
    const since = newSince(first, NOW);
    assert.equal(since, new Date(Date.parse(first) + HOUR).toISOString());
    const value = (at) => ({ id: at, type: "gift_card", amount: 2500, currency: "USD", status: "active", confidence: "high", expiry_state: "active", created_at: at, expiry_date: null, service_name: "Shop" });
    assert.deepEqual(foundMoney([value(first), value(ago(2))], since), [{ at: ago(2), cents: 2500, currency: "USD" }]);
    // Never further back than 90 days
    assert.equal(newSince(ago(400), NOW), ago(90));
});

test("a breach already known isn't new when it turns up on a second account", () => {
    const breach = (name) => ({ name, breach_date: "2019-02-01", data_classes: ["Passwords"] });
    const rows = [
        { breach_id: "1", at: ago(40), breach: breach("Old") },
        { breach_id: "2", at: ago(2), breach: breach("Old") },
        { breach_id: "3", at: ago(3), breach: breach("Fresh") },
        { breach_id: "4", at: ago(1), breach: breach("Fresh") },
    ];
    assert.deepEqual(foundBreaches(rows, ago(30)), [{ at: ago(3), name: "Fresh", year: "2019", passwords: true }]);
});

test("a breach is shown by its readable title", () => {
    const breach = { name: "UnderArmour", breach_date: null, data_classes: null, raw: { Title: "Under Armour" } };
    assert.equal(foundBreaches([{ breach_id: "1", at: ago(1), breach }], ago(30))[0].name, "Under Armour");
});

test("many waiting requests don't hide something about to expire", () => {
    const items = [1, 2, 3, 4].map((n) => ({ id: `r${n}`, kind: "request" })).concat({ id: "v1", kind: "expiring" });
    assert.deepEqual(shownWaiting(items).map((i) => i.id), ["r1", "r2", "v1"]);
});

test("only what happened after the last visit is listed, and nothing when nothing did", () => {
    const data = { accounts: [{ at: ago(1), name: "Etsy" }, { at: ago(8), name: "Uber" }], breaches: [], money: [] };
    const [line, ...rest] = changesSince(data, NOW.getTime() - 5 * DAY, NOW);
    assert.equal(rest.length, 0);
    assert.equal(line.title, "1 new account found");
    assert.equal(line.detail, "Etsy");
    assert.deepEqual(changesSince(data, NOW.getTime() - HOUR, NOW), []);
    // No last visit on this device: the last 30 days
    assert.equal(changesSince(data, null, NOW)[0].title, "2 new accounts found");
});

test("expiring money: real amounts in the total, soonest first, and no merchant for free users", () => {
    const v = (id, days, over = {}) => ({
        id, type: "gift_card", amount: 2500, currency: "USD", status: "active", confidence: "high", expiry_state: "active", created_at: ago(50),
        expiry_date: new Date(NOW.getTime() + days * DAY).toISOString().slice(0, 10), service_name: "Shop", ...over,
    });
    const rows = [v("late", 20), v("soon", 1), v("past", -1), v("far", 45), v("free", 5, { amount: 0 }), v("unsure", 5, { confidence: "low" })];
    const paid = expiringItems(rows, true, NOW);
    assert.deepEqual(paid.map((i) => i.id), ["value:soon", "value:late"]);
    assert.equal(paid[0].title, "Shop $25 gift card expires tomorrow");
    assert.equal(expiringItems([v("x", 1, { currency: null })], true, NOW)[0].title, "Shop gift card expires tomorrow");
    for (const i of expiringItems(rows, false, NOW)) assert.doesNotMatch(JSON.stringify(i), /Shop/);
});

test("requests waiting on the user match the Deletions tab", () => {
    const r = (id, status) => ({ id, name: "Etsy", status, flow_version: 2, deletion_method: "email", sent_at: ago(9), follow_up_count: 0, next_follow_up_at: null, last_reply_category: null });
    assert.deepEqual(waitingRequests([r("a", "received"), r("b", "sent"), r("c", "queued"), r("d", "needs_verification")]).map((w) => w.id), ["request:a", "request:d"]);
});

const scan = (over = {}) => scanStatus({
    plan: "free", allowance: 1, active: 0, credits: 0, connected: [{ email: "a@gmail.com", provider: "gmail" }],
    finished: [{ email: "a@gmail.com", email_provider: "gmail", completed_at: ago(20) }], now: NOW, ...over,
});

test("the free scan is offered when it's back and worth running", () => {
    assert.equal(shouldOfferScan(scan(), NOW), true);
    assert.equal(shouldOfferScan(scan({ finished: [{ email: "a@gmail.com", email_provider: "gmail", completed_at: ago(2) }] }), NOW), false);
    assert.equal(shouldOfferScan(scan({ active: 1 }), NOW), false);
    assert.equal(shouldOfferScan(scan({ connected: [] }), NOW), false);
    assert.equal(shouldOfferScan(scan({ plan: "pro", allowance: Infinity }), NOW), false);
    assert.equal(scan({ finished: [] }), null);
});

test("a used scan says when the next one is, across the year end", () => {
    const used = scan({ allowance: 0 });
    assert.equal(used.state, "used");
    assert.equal(used.nextAt, "2027-01-01T00:00:00.000Z");
});

test("the inbox that has waited longest is scanned next", () => {
    const connected = [{ email: "a@gmail.com", provider: "gmail" }, { email: "B@outlook.com", provider: "outlook" }];
    const finished = [{ email: "a@gmail.com", email_provider: "gmail", completed_at: ago(9) }, { email: "b@outlook.com", email_provider: "outlook", completed_at: ago(30) }];
    assert.equal(scan({ connected, finished }).inbox.email, "B@outlook.com");
    // Never scanned goes first
    assert.equal(scan({ connected, finished: [finished[1]] }).inbox.email, "a@gmail.com");
});

test("the calendar reminder repeats monthly from a day the scan has reset everywhere", () => {
    assert.equal(firstReminder(NOW).toISOString().slice(0, 10), "2027-01-02");
    const ics = calendarFile(NOW);
    assert.match(ics, /DTSTART;VALUE=DATE:20270102\r\nDTEND;VALUE=DATE:20270103\r\nRRULE:FREQ=MONTHLY\r\n/);
    for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, line);
    const url = new URL(googleCalendarUrl(NOW));
    assert.equal(url.searchParams.get("dates"), "20270102/20270103");
    assert.equal(url.searchParams.get("recur"), "RRULE:FREQ=MONTHLY");
});

test("the last visit stays in the browser and free users' hidden names stay on the server", () => {
    assert.doesNotMatch(read("app/api/dashboard/whats-new/route.ts"), /searchParams|\.insert\(|\.update\(|\.upsert\(/);
    assert.match(read("app/api/dashboard/whats-new/route.ts"), /name: paid \?/);
    const events = read("app/(protected)/dashboard/_components/whats_new.tsx").match(/trackFunnel\(\{[^}]*\{[^}]*\}/g);
    for (const e of events) assert.doesNotMatch(e, /email|visitor/);
});

// The Accounts list is paged on the server: counts and the score still cover every account,
// only the rows sent back are one page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { parsePaging, pageOf, ACCOUNTS_PAGE_SIZE, ACCOUNTS_MAX_PAGE_SIZE } = await import("../lib/account-paging.ts");
const rows = Array.from({ length: 60 }, (_, i) => i + 1);
const q = (s) => new URLSearchParams(s);

test("no page param returns the whole list (other callers unchanged)", () => {
    assert.equal(parsePaging(q("")), null);
    assert.deepEqual(pageOf(rows, null).rows.length, 60);
});

test("pages slice the list in order", () => {
    const p2 = pageOf(rows, parsePaging(q("page=2&pageSize=25")));
    assert.deepEqual([p2.rows[0], p2.rows.at(-1)], [26, 50]);
    assert.equal(p2.pageCount, 3);
    assert.deepEqual(pageOf(rows, parsePaging(q("page=3&pageSize=25"))).rows, [51, 52, 53, 54, 55, 56, 57, 58, 59, 60]);
});

test("bad or oversized input is clamped; a page past the end shows the last page", () => {
    assert.deepEqual(parsePaging(q("page=-4")), { page: 1, pageSize: ACCOUNTS_PAGE_SIZE });
    assert.equal(parsePaging(q("page=1&pageSize=100000")).pageSize, ACCOUNTS_MAX_PAGE_SIZE);
    const past = pageOf(rows, parsePaging(q("page=9&pageSize=25")));
    assert.equal(past.page, 3);
    assert.equal(past.rows.length, 10);
    assert.deepEqual(pageOf([], parsePaging(q("page=1"))), { rows: [], page: 1, pageSize: ACCOUNTS_PAGE_SIZE, pageCount: 1 });
});

test("the route pages after filtering and reports the filtered total", () => {
    const s = readFileSync(new URL("../app/api/dashboard/accounts/route.ts", import.meta.url), "utf8");
    const paged = s.indexOf("pageOf(filteredAccounts, paging)");
    assert.ok(paged > s.indexOf("filteredAccounts.sort("), "sorted before paging");
    assert.ok(s.includes("filteredCount,"));
    assert.ok(s.includes("pageCount,"));
});

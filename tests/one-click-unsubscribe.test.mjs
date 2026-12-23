// One-click unsubscribe (RFC 8058) is sent from the server, so it must only reach public https
// senders and never follow redirects. Fake fetch and DNS only: nothing leaves this machine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { isOneClickTarget, sendOneClickUnsubscribe, runOneClickUnsubscribes, ONE_CLICK_MAX_PER_REQUEST } =
  await import("../lib/one-click-unsubscribe.ts");

const publicDns = async () => [{ address: "93.184.216.34" }];
function fakeFetch(status = 200) {
  const calls = [];
  const fn = async (url, init) => (calls.push({ url, init }), { status });
  return { fn, calls };
}

test("sends the RFC 8058 POST without following redirects", async () => {
  const f = fakeFetch(202);
  const r = await sendOneClickUnsubscribe("https://list.example.com/u?t=abc", { fetch: f.fn, lookup: publicDns });
  assert.equal(r.ok, true);
  assert.equal(f.calls.length, 1);
  const { init } = f.calls[0];
  assert.equal(init.method, "POST");
  assert.equal(init.body, "List-Unsubscribe=One-Click");
  assert.equal(init.headers["Content-Type"], "application/x-www-form-urlencoded");
  assert.equal(init.redirect, "manual");
});

test("a refused unsubscribe isn't counted as done", async () => {
  for (const status of [400, 404, 500]) {
    assert.equal((await sendOneClickUnsubscribe("https://x.example.com/u", { fetch: fakeFetch(status).fn, lookup: publicDns })).ok, false);
  }
  const throwing = async () => { throw new Error("timeout"); };
  assert.equal((await sendOneClickUnsubscribe("https://x.example.com/u", { fetch: throwing, lookup: publicDns })).ok, false);
});

test("never reaches non-https, internal or private hosts", async () => {
  for (const url of [
    "http://example.com/u", "mailto:u@example.com", "https://localhost/u", "https://127.0.0.1/u",
    "https://10.0.0.5/u", "https://192.168.1.1/u", "https://169.254.169.254/latest", "https://[::1]/u",
    "https://example.com:8443/u", "https://user:pw@example.com/u", "https://metadata.internal/u", "https://intranet/u",
  ]) assert.equal(isOneClickTarget(url), false, url);

  const f = fakeFetch();
  const r = await sendOneClickUnsubscribe("https://sneaky.example.com/u", { fetch: f.fn, lookup: async () => [{ address: "10.1.2.3" }] });
  assert.equal(r.ok, false);
  assert.equal(f.calls.length, 0, "a host resolving to a private address isn't called");
});

test("bulk runs are capped and report only the ones that worked", async () => {
  const items = Array.from({ length: ONE_CLICK_MAX_PER_REQUEST + 5 }, (_, i) => ({ id: `n${i}`, url: `https://s${i}.example.com/u` }));
  const fetchFn = async (url) => ({ status: url.includes("//s3.") ? 500 : 200 });
  const done = await runOneClickUnsubscribes(items, { fetch: fetchFn, lookup: publicDns });
  assert.equal(done.size, ONE_CLICK_MAX_PER_REQUEST - 1);
  assert.ok(!done.has("n3"));
  assert.ok(!done.has(`n${ONE_CLICK_MAX_PER_REQUEST}`), "over the cap: its page is opened instead");
});

test("the batch route sends one-click first and returns the rest to open", () => {
  const s = readFileSync(new URL("../app/api/dashboard/newsletters/nuke/route.ts", import.meta.url), "utf8");
  assert.ok(s.includes("unsubscribe_one_click"));
  assert.ok(s.includes("runOneClickUnsubscribes(links.filter(l => l.oneClick))"));
  assert.ok(s.includes("links.filter(l => !oneClickDone.has(l.id))"));
});

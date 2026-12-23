/**
 * RFC 8058 one-click unsubscribe: a POST of "List-Unsubscribe=One-Click" to the
 * https link from the sender's List-Unsubscribe header (only when the email also
 * had List-Unsubscribe-Post). Runs on the server, so the target is checked first:
 * https on the default port, a public host, no redirects followed.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export const ONE_CLICK_TIMEOUT_MS = 6000;
/** Per request; the rest fall back to opening the page */
export const ONE_CLICK_MAX_PER_REQUEST = 80;
const CONCURRENCY = 10;

function isPrivateAddress(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^::ffff:/, "");
  if (isIP(v) === 4) {
    const [a, b] = v.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("ff");
}

/** Cheap checks on the URL itself */
export function isOneClickTarget(url?: string | null): boolean {
  if (!url) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  if (u.port && u.port !== "443") return false;
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host.includes(".") || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return false;
  if (isIP(host) && isPrivateAddress(host)) return false;
  return true;
}

type Lookup = (host: string) => Promise<{ address: string }[]>;
const defaultLookup: Lookup = (host) => lookup(host, { all: true });

export async function sendOneClickUnsubscribe(
  url: string,
  deps: { fetch?: typeof fetch; lookup?: Lookup } = {},
): Promise<{ ok: boolean; status?: number; reason?: string }> {
  if (!isOneClickTarget(url)) return { ok: false, reason: "unsafe_url" };
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  try {
    if (!isIP(host)) {
      const addrs = await (deps.lookup ?? defaultLookup)(host);
      if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) return { ok: false, reason: "private_host" };
    }
    const res = await (deps.fetch ?? fetch)(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
      redirect: "manual",
      signal: AbortSignal.timeout(ONE_CLICK_TIMEOUT_MS),
    });
    // 2xx is the RFC's answer; a redirect after the POST means it was accepted
    return { ok: res.status >= 200 && res.status < 400, status: res.status };
  } catch {
    return { ok: false, reason: "request_failed" };
  }
}

/** Run one-click unsubscribes with a small concurrency; returns the ids that worked. */
export async function runOneClickUnsubscribes(
  items: { id: string; url: string }[],
  deps?: Parameters<typeof sendOneClickUnsubscribe>[1],
): Promise<Set<string>> {
  const done = new Set<string>();
  const queue = items.slice(0, ONE_CLICK_MAX_PER_REQUEST);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (i < queue.length) {
        const item = queue[i++];
        const r = await sendOneClickUnsubscribe(item.url, deps);
        if (r.ok) done.add(item.id);
      }
    }),
  );
  return done;
}

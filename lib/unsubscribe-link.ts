/**
 * Which unsubscribe link to show a user.
 *
 * The user's own link (user_services.unsubscribe_url, saved by their scan) comes
 * first. services.unsubscribe_url is shared by every user of a sender; older
 * scans wrote personal links there, so it is only used when nothing in it
 * identifies a recipient. Keep isPersonalUnsubscribeLink in step with the
 * backend's src/utils/unsubscribe.ts.
 */

/**
 * Most unsubscribe links carry a token or address that identifies the recipient
 * (https://x.com/unsub?u=8f3a...&e=jane%40gmail.com). One user's link must never
 * be shown to another user, so such links are only stored per user
 * (user_services), never on the shared services row.
 */
export function isPersonalUnsubscribeLink(url?: string | null): boolean {
    if (!url) return false;
    let decoded = url;
    try {
        decoded = decodeURIComponent(url);
    } catch {
        // keep raw
    }
    // An email address anywhere but the mailto target itself
    const withoutTarget = decoded.replace(/^mailto:[^?]*/i, "");
    if (/[^\s@/?&=]+@[^\s@/?&=]+\.[a-z]{2,}/i.test(withoutTarget)) return true;
    // A mailto target with a token in it (unsub-8f3a9c...@list.example.com)
    const target = decoded.match(/^mailto:([^?]*)/i)?.[1] || "";
    if (/[a-z0-9_.+=-]{16,}@/i.test(target) && /\d/.test(target)) return true;
    // Any query string, or a long id-like path segment
    if (!/^mailto:/i.test(decoded)) {
        let parsed: URL;
        try {
            parsed = new URL(url);
        } catch {
            return true; // unparseable: don't share it
        }
        if (parsed.search.length > 1 || parsed.hash.length > 1) return true;
        if (parsed.pathname.split("/").some((seg) => seg.length >= 16 && /\d/.test(seg) && /[a-z]/i.test(seg))) return true;
    } else if (/\?.*(subject|body)=[^&]*[a-z0-9]{12,}/i.test(decoded) && /\?.*\d/.test(decoded)) {
        return true;
    }
    return false;
}

type LinkFields = {
  unsubscribe_url?: string | null;
  unsubscribe_method?: string | null;
  unsubscribe_one_click?: boolean | null;
};

export function pickUnsubscribe(
  own: LinkFields | null | undefined,
  shared: LinkFields | null | undefined,
): { url: string | null; method: string | null; oneClick: boolean } {
  if (own?.unsubscribe_url) {
    return { url: own.unsubscribe_url, method: own.unsubscribe_method || "link", oneClick: !!own.unsubscribe_one_click };
  }
  if (shared?.unsubscribe_url && !isPersonalUnsubscribeLink(shared.unsubscribe_url)) {
    return { url: shared.unsubscribe_url, method: shared.unsubscribe_method || "link", oneClick: false };
  }
  // "manual" (no link, unsubscribe by hand) holds nothing personal
  const manual = [own?.unsubscribe_method, shared?.unsubscribe_method].includes("manual");
  return { url: null, method: manual ? "manual" : null, oneClick: false };
}

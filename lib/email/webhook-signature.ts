import { createHmac, timingSafeEqual } from "crypto";

const TOLERANCE_SECONDS = 5 * 60;

// Resend signs webhooks the Svix way: HMAC-SHA256 over "<id>.<timestamp>.<body>", base64, in
// "svix-signature" as space-separated "v1,<sig>" entries. The secret is "whsec_<base64 key>".
export function signatureValid(
    body: string,
    headers: { id: string | null; timestamp: string | null; signature: string | null },
    secret = process.env.RESEND_WEBHOOK_SECRET,
    now = Date.now(),
): boolean {
    if (!secret || !headers.id || !headers.timestamp || !headers.signature) return false;
    const ts = Number(headers.timestamp);
    if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > TOLERANCE_SECONDS) return false;
    const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
    const expected = createHmac("sha256", key).update(`${headers.id}.${headers.timestamp}.${body}`).digest();
    return headers.signature.split(" ").some((entry) => {
        const [version, sig] = entry.split(",");
        if (version !== "v1" || !sig) return false;
        const given = Buffer.from(sig, "base64");
        return given.length === expected.length && timingSafeEqual(given, expected);
    });
}

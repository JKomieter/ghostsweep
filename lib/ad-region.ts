// Server side of the ad-pixel geo-gate (see lib/ad-consent.ts for the browser side).
// We have no consent banner, so visitors where ad cookies need opt-in consent get no ad pixels at all:
// the EU, the rest of the EEA (GDPR + ePrivacy) and the UK (UK GDPR + PECR).

const CONSENT_REQUIRED = new Set([
    // EU
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
    "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
    // Rest of the EEA
    "IS", "LI", "NO",
    // UK
    "GB",
]);

/**
 * Whether ad pixels may load for a visitor from `country` (ISO 3166-1 alpha-2, from Vercel's geo header).
 * Unknown country: blocked in production (fail closed), allowed in development, where there's no header.
 */
export function adPixelsAllowedIn(country: string | undefined, isProduction: boolean): boolean {
    if (!country) return !isProduction;
    return !CONSENT_REQUIRED.has(country.toUpperCase());
}

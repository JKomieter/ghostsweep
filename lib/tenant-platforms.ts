// Platforms where every subdomain belongs to a different customer: acme.zendesk.com is Acme's help
// desk, myapp-1a2b3.firebaseapp.com is someone's app. Each one is its own service, and Zendesk's own
// address is never "on the domain" of a customer's help desk. Mirrors ghostsweep-api
// src/utils/tenant-platforms.ts; keep the two lists in sync.

const TENANT_PLATFORMS: Record<string, { reserved: string[] }> = {
    "zendesk.com": {
        reserved: ["www", "support", "help", "mail", "email", "status", "developer", "developers", "api", "app", "static", "assets", "go", "info", "news", "marketing", "partners", "community"],
    },
    "firebaseapp.com": { reserved: ["www"] },
};

/** "mail.acme.zendesk.com" -> { tenant: "acme", platform: "zendesk.com", domain: "acme.zendesk.com" }; null otherwise */
export function tenantOf(host: string | null | undefined): { tenant: string; platform: string; domain: string } | null {
    const h = (host ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
    for (const [platform, { reserved }] of Object.entries(TENANT_PLATFORMS)) {
        if (!h.endsWith(`.${platform}`)) continue;
        const labels = h.slice(0, -platform.length - 1).split(".");
        const tenant = labels[labels.length - 1];
        if (!tenant || reserved.includes(tenant)) return null;
        return { tenant, platform, domain: `${tenant}.${platform}` };
    }
    return null;
}

// Platforms where every subdomain belongs to a different customer: acme.zendesk.com is Acme's help
// desk, myapp-1a2b3.firebaseapp.com is someone's app, kbdfans.myshopify.com is a store. Each one is
// its own service, and the platform's own address is never "on the domain" of a customer's account.
// Mirrors ghostsweep-api src/utils/tenant-platforms.ts; keep the two lists in sync.

/** How the backend names a customer: help desks and sites by their subdomain, hosted apps by their emails */
type Kind = "helpdesk" | "app" | "site";

type Platform = {
    kind: Kind;
    /** Subdomains the platform uses itself, on top of COMMON_RESERVED */
    reserved?: string[];
    /** Two-letter subdomains are languages or countries (fr.wordpress.com), not customers */
    languageSubdomains?: boolean;
};

/** Subdomains platforms keep for themselves: support.zendesk.com is Zendesk's own help center */
const COMMON_RESERVED = [
    "www", "api", "app", "apps", "support", "help", "status", "docs", "developer", "developers", "mail", "email",
    "static", "assets", "cdn", "blog", "news", "community", "partners", "account", "accounts", "login", "auth",
    "admin", "dashboard", "go", "info", "marketing", "public-api",
];

const TENANT_PLATFORMS: Record<string, Platform> = {
    // Help desks: support@acme.zendesk.com
    "zendesk.com": { kind: "helpdesk" },
    "freshdesk.com": { kind: "helpdesk" },
    "helpscoutdocs.com": { kind: "helpdesk" },
    "intercom.help": { kind: "helpdesk" },
    "gorgias.help": { kind: "helpdesk" },
    // Hosted apps: noreply@myapp-1a2b3.firebaseapp.com
    "firebaseapp.com": { kind: "app" },
    "web.app": { kind: "app" },
    "appspot.com": { kind: "app" },
    "appspotmail.com": { kind: "app" },
    "herokuapp.com": { kind: "app" },
    "vercel.app": { kind: "app" },
    "netlify.app": { kind: "app" },
    "pages.dev": { kind: "app" },
    "workers.dev": { kind: "app" },
    "azurewebsites.net": { kind: "app" },
    "bubbleapps.io": { kind: "app" },
    // Stores, sites and workspaces: kbdfans.myshopify.com, acme.atlassian.net (Jira)
    "myshopify.com": { kind: "site" },
    "atlassian.net": { kind: "site" },
    "wordpress.com": { kind: "site", languageSubdomains: true },
    "blogspot.com": { kind: "site", languageSubdomains: true },
    "wixsite.com": { kind: "site" },
    "webflow.io": { kind: "site" },
    "github.io": { kind: "site" },
    "gitlab.io": { kind: "site" },
    "notion.site": { kind: "site" },
    "gitbook.io": { kind: "site" },
    "carrd.co": { kind: "site" },
};

/** "Support@Acme.Zendesk.com" host -> { tenant: "acme", platform: "zendesk.com", domain: "acme.zendesk.com" } */
export function tenantOf(host: string | null | undefined): { tenant: string; platform: string; domain: string; kind: Kind } | null {
    const h = (host ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
    for (const [platform, p] of Object.entries(TENANT_PLATFORMS)) {
        if (!h.endsWith(`.${platform}`)) continue;
        // The label right before the platform: "mail.acme.zendesk.com" is still Acme
        const labels = h.slice(0, -platform.length - 1).split(".");
        const tenant = labels[labels.length - 1];
        if (!tenant || COMMON_RESERVED.includes(tenant) || p.reserved?.includes(tenant)) return null;
        if (p.languageSubdomains && /^[a-z]{2}$/.test(tenant)) return null;
        return { tenant, platform, domain: `${tenant}.${platform}`, kind: p.kind };
    }
    return null;
}

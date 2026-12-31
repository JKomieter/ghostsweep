// Sitemap entries. lastmod only where there's a real content date: posts use their last edit (or
// publish) date and /blogs its newest post. Static pages have no reliable edit date, so they get none
// (the build time isn't a content change).
import type { MetadataRoute } from "next";

export const SITE_URL = "https://www.ghostsweep.com";

type StaticPage = {
    path: string;
    changeFrequency: NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;
    priority: number;
};

export const STATIC_PAGES: StaticPage[] = [
    // --- Main pages (highest priority) ---
    { path: "/", changeFrequency: "weekly", priority: 1.0 },

    // --- Feature/Service pages (high priority) ---
    { path: "/breach-check", changeFrequency: "monthly", priority: 0.9 },
    { path: "/how-it-works", changeFrequency: "monthly", priority: 0.85 },
    { path: "/pricing", changeFrequency: "monthly", priority: 0.85 },
    { path: "/security", changeFrequency: "monthly", priority: 0.85 },
    { path: "/inbox-access", changeFrequency: "monthly", priority: 0.8 },
    { path: "/saymine-alternative", changeFrequency: "monthly", priority: 0.8 },

    // --- Company pages ---
    { path: "/about", changeFrequency: "yearly", priority: 0.6 },

    // --- Content pages ---
    { path: "/blogs", changeFrequency: "weekly", priority: 0.7 },

    // --- Legal/Policy pages ---
    { path: "/privacy", changeFrequency: "monthly", priority: 0.6 },
    { path: "/terms", changeFrequency: "yearly", priority: 0.5 },

    // --- Support pages --- (/support/report needs a login, so it isn't listed)
    { path: "/help", changeFrequency: "monthly", priority: 0.6 },
];

export type SitemapPost = { slug: string | null; published_at: string | null; updated_at: string | null };

const toDate = (d: string | null) => {
    if (!d) return undefined;
    const t = new Date(d);
    return Number.isNaN(t.getTime()) ? undefined : t;
};

/** The post's last real change: its last edit, or its publish date if it hasn't been edited since. */
export function postLastModified(post: SitemapPost): Date | undefined {
    const published = toDate(post.published_at);
    const updated = toDate(post.updated_at);
    if (published && updated) return updated > published ? updated : published;
    return updated ?? published;
}

export function buildSitemap(posts: SitemapPost[]): MetadataRoute.Sitemap {
    const postEntries = posts
        .filter((post) => post.slug)
        .map((post) => ({
            url: `${SITE_URL}/blogs/${post.slug}`,
            lastModified: postLastModified(post),
            changeFrequency: "monthly" as const,
            priority: 0.65,
        }));

    const newestPost = postEntries
        .map((e) => e.lastModified)
        .filter((d): d is Date => !!d)
        .sort((a, b) => b.getTime() - a.getTime())[0];

    const staticEntries: MetadataRoute.Sitemap = STATIC_PAGES.map((page) => ({
        url: `${SITE_URL}${page.path}`,
        ...(page.path === "/blogs" && newestPost ? { lastModified: newestPost } : {}),
        changeFrequency: page.changeFrequency,
        priority: page.priority,
    }));

    return [...staticEntries, ...postEntries];
}

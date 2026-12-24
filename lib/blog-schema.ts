// Blog post structured data. Kept apart from lib/blog.ts (which needs next/cache) so it's testable.
import type { BlogPost } from "./blog";

/** The byline and schema author on every post. */
export const BLOG_AUTHOR = { name: "Joel Komieter", url: "https://www.ghostsweep.com/about" } as const;

const SITE_LOGO = "https://znlaksqttxokoeavwqjf.supabase.co/storage/v1/object/public/news/ghost-svgrepo-com.png";

const iso = (d: string | null | undefined) => {
    if (!d) return undefined;
    const t = new Date(d);
    return Number.isNaN(t.getTime()) ? undefined : t.toISOString();
};

/** BlogPosting JSON-LD for a post. dateModified is left out when the post has no edit date. */
export function blogPostingSchema(post: BlogPost) {
    const url = `https://www.ghostsweep.com/blogs/${post.slug}`;
    const published = iso(post.published_at);
    const modified = iso(post.updated_at);
    return {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        headline: post.title,
        description: post.excerpt || undefined,
        image: post.cover_image_url || SITE_LOGO,
        datePublished: published,
        // An edit timestamp from before publishing isn't a modification
        dateModified: modified && (!published || modified >= published) ? modified : undefined,
        mainEntityOfPage: { "@type": "WebPage", "@id": url },
        author: { "@type": "Person", name: BLOG_AUTHOR.name, url: BLOG_AUTHOR.url },
        publisher: {
            "@type": "Organization",
            name: "GhostSweep",
            logo: { "@type": "ImageObject", url: SITE_LOGO },
        },
    };
}

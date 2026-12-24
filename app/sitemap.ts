import type { MetadataRoute } from 'next'
import { createServerClient } from '@supabase/ssr'
import { buildSitemap, type SitemapPost } from '@/lib/sitemap-entries'

// Regenerate the sitemap at most once per hour so new posts get picked up.
export const revalidate = 3600

async function getPublishedPosts(): Promise<SitemapPost[]> {
    // Cookie-less client: the sitemap is public and must not depend on request cookies.
    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        { cookies: { getAll: () => [], setAll: () => {} } }
    )

    const { data, error } = await supabase
        .from('blog_posts')
        .select('slug, published_at, updated_at')
        .eq('status', 'published')
        .order('published_at', { ascending: false })

    if (error) {
        console.error('[sitemap] Failed to fetch blog posts:', error)
        return []
    }
    return data ?? []
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    let posts: SitemapPost[] = []
    try {
        posts = await getPublishedPosts()
    } catch (error) {
        console.error('[sitemap] Unexpected error fetching blog posts:', error)
    }
    return buildSitemap(posts)
}

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getFeaturedPosts } from "@/lib/blog";
import { BlogPostCard } from "@/components/blog-post-card";

/** Server component: 3 hand-picked posts (lib/featured-posts.ts), rendered into the homepage. */
export default async function FeaturedBlogs() {
    const posts = await getFeaturedPosts(3);
    if (posts.length === 0) return null;

    return (
        <section className="border-t border-border py-14 sm:py-20 lg:py-24" id="blog">
            <div className="mx-auto max-w-5xl px-6">
                <div className="mb-10 flex flex-col gap-4 sm:mb-12 sm:flex-row sm:items-end sm:justify-between">
                    <div className="space-y-3">
                        <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">From the blog</p>
                        <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Good places to start</h2>
                    </div>
                    <Link
                        href="/blogs"
                        className="group inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-foreground/60 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        View all articles
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                </div>

                {/* Phones get the first post and the link to the rest: three tall cards were two screens of scrolling */}
                <div className="grid gap-5 max-md:[&>*:not(:first-child)]:hidden md:grid-cols-3">
                    {posts.map((post) => (
                        <BlogPostCard key={post.id} post={post} />
                    ))}
                </div>
            </div>
        </section>
    );
}

// app/(home)/blogs/page.tsx
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, Ghost } from "lucide-react";
import { getBlogPage } from "@/lib/blog";
import { BlogPostCard } from "@/components/blog-post-card";

// Blog JSON-LD: the index pages only (posts carry their own BlogPosting)
const blogSchema = {
    "@context": "https://schema.org",
    "@type": "Blog",
    name: "GhostSweep Blog",
    description: "Privacy, security, and digital footprint management insights.",
    url: "https://www.ghostsweep.com/blogs",
    publisher: {
        "@type": "Organization",
        name: "GhostSweep",
        logo: {
            "@type": "ImageObject",
            url: "https://znlaksqttxokoeavwqjf.supabase.co/storage/v1/object/public/news/ghost-svgrepo-com.png",
        },
    },
};

type PageProps = { searchParams: Promise<{ page?: string }> };

function parsePage(raw: string | undefined) {
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : 1;
}

function pageHref(page: number) {
    return page <= 1 ? "/blogs" : `/blogs?page=${page}`;
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
    const page = parsePage((await searchParams).page);
    if (page === 1) return {};
    return {
        title: `Blog – Page ${page} | GhostSweep`,
        alternates: { canonical: `https://www.ghostsweep.com${pageHref(page)}` },
    };
}

export default async function BlogIndexPage({ searchParams }: PageProps) {
    const requestedPage = parsePage((await searchParams).page);
    // Cached per page (see lib/blog.ts) — only one page of posts is fetched.
    const { posts, page, totalPages } = await getBlogPage(requestedPage);

    if (posts.length === 0 && requestedPage > 1) notFound();

    return (
        <main className="min-h-screen bg-background">
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(blogSchema) }} />
            <div className="mx-auto max-w-4xl px-6 pt-24 pb-20 sm:pt-32 space-y-12">
                {/* Header */}
                <header className="text-center max-w-2xl mx-auto space-y-5">
                    <div className="inline-flex items-center gap-2 rounded-md border border-foreground/10 bg-foreground/5 px-4 py-1.5 text-xs text-foreground/60">
                        <Ghost className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                        GhostSweep Blog
                    </div>

                    <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-foreground leading-[1.08]">
                        Privacy insights.
                        <br />
                        <span className="text-foreground/60">Practical guides.</span>
                    </h1>
                    <p className="text-base text-foreground/65 font-normal leading-relaxed max-w-lg mx-auto">
                        Deep dives on data breaches, forgotten accounts, privacy laws,
                        and practical ways to reduce your digital footprint.
                    </p>
                </header>

                {/* Empty state */}
                {posts.length === 0 && (
                    <div className="rounded-2xl border border-foreground/5 bg-foreground/2 p-8 text-center">
                        <p className="text-sm text-foreground/65">
                            No articles published yet. Check back soon.
                        </p>
                    </div>
                )}

                {/* Posts grid */}
                {posts.length > 0 && (
                    <section className="grid gap-5 md:grid-cols-2">
                        {posts.map((post, i) => (
                            <BlogPostCard key={post.id} post={post} priority={i < 2} />
                        ))}
                    </section>
                )}

                {/* Pagination */}
                {totalPages > 1 && (
                    <nav
                        aria-label="Blog pagination"
                        className="flex items-center justify-between gap-4 border-t border-foreground/5 pt-8 text-sm"
                    >
                        {page > 1 ? (
                            <Link
                                href={pageHref(page - 1)}
                                rel="prev"
                                className="inline-flex items-center gap-1.5 rounded-md border border-foreground/10 px-4 py-2 text-foreground/70 hover:text-foreground hover:border-foreground/20 transition"
                            >
                                <ArrowLeft className="h-3.5 w-3.5" />
                                Newer
                            </Link>
                        ) : (
                            <span />
                        )}

                        {/* A plain link to every page, so crawlers reach every post */}
                        <ol className="flex flex-wrap items-center justify-center gap-1">
                            {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                                <li key={n}>
                                    {n === page ? (
                                        <span
                                            aria-current="page"
                                            className="inline-flex h-8 min-w-8 items-center justify-center rounded-md bg-foreground px-2 text-xs font-medium text-background"
                                        >
                                            {n}
                                        </span>
                                    ) : (
                                        <Link
                                            href={pageHref(n)}
                                            aria-label={`Page ${n}`}
                                            className="inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-xs text-foreground/60 hover:bg-foreground/5 hover:text-foreground transition"
                                        >
                                            {n}
                                        </Link>
                                    )}
                                </li>
                            ))}
                        </ol>

                        {page < totalPages ? (
                            <Link
                                href={pageHref(page + 1)}
                                rel="next"
                                className="inline-flex items-center gap-1.5 rounded-md border border-foreground/10 px-4 py-2 text-foreground/70 hover:text-foreground hover:border-foreground/20 transition"
                            >
                                Older
                                <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                        ) : (
                            <span />
                        )}
                    </nav>
                )}
            </div>
        </main>
    );
}

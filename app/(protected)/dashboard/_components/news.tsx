import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { useQuery } from "@tanstack/react-query"
import { ExternalLink } from "lucide-react";
import Image from "next/image";

interface NewsProps {
    id: string;
    title: string;
    link: string;
    description: string;
    created_at: string;
    image_url: string
}

export default function News() {
    const { data, status } = useQuery({
        queryKey: ['news'],
        queryFn: async (): Promise<NewsProps> => {
            const res = await fetch('/api/news')
            if (!res.ok) {
                throw new Error('Network response was not ok')
            }
            const data = await res.json()
            return data.news
        },
    })

    const truncatedDescription =
        data?.description && data.description.length > 180
            ? data.description.slice(0, 180) + "…"
            : data?.description

    return (
        <section className="flex min-h-[280px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            {status === "success" && data?.image_url && (
                <div className="relative aspect-[16/9] w-full shrink-0 border-b border-border bg-muted">
                    <Image
                        src={data.image_url}
                        alt={data.title}
                        fill
                        sizes="(min-width: 1024px) 33vw, 100vw"
                        className="object-cover"
                        priority={false}
                    />
                </div>
            )}

            <div className="flex flex-1 flex-col p-5 sm:p-6">
                <div className="space-y-1">
                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Privacy news</p>
                    {status !== "success" && (
                        <p className="text-sm text-foreground/55">Stay updated on data breaches and privacy trends.</p>
                    )}
                </div>

                {/* States */}
                {status === "pending" && (
                    <SkeletonGroup label="Loading news" className="mt-5 flex flex-1 flex-col gap-4">
                        {Array.from({ length: 3 }).map((_, i) => (
                            <div key={i} className="space-y-2">
                                <Skeleton className="h-3.5 w-11/12" />
                                <Skeleton className="h-3.5 w-3/5" />
                                <Skeleton className="h-2.5 w-20" />
                            </div>
                        ))}
                    </SkeletonGroup>
                )}

                {status === "error" && (
                    <div className="flex flex-1 flex-col items-center justify-center text-sm text-foreground/55">
                        Couldn&apos;t load the news.
                    </div>
                )}

                {status === "success" && !data && (
                    <div className="flex flex-1 flex-col items-center justify-center text-sm text-foreground/55">
                        No news available right now.
                    </div>
                )}

                {status === "success" && data && (
                    <>
                        <h3 className="mt-3 text-lg font-semibold leading-snug tracking-tight text-foreground">
                            {data.title}
                        </h3>
                        {truncatedDescription && (
                            <p className="mt-2 flex-1 text-sm leading-relaxed text-foreground/60">
                                {truncatedDescription}
                            </p>
                        )}

                        <a
                            href={data.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-5 inline-flex items-center gap-1.5 self-start text-sm font-medium text-primary hover:underline hover:underline-offset-4"
                        >
                            Read more
                            <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                    </>
                )}
            </div>
        </section>
    )
}

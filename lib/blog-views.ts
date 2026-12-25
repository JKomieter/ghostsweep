import { userAgent } from "next/server";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A blog slug from a request body, or null if it isn't one. */
export function parseSlug(body: unknown): string | null {
    const slug = (body as { slug?: unknown } | null)?.slug;
    return typeof slug === "string" && slug.length <= 200 && SLUG.test(slug) ? slug : null;
}

/** Real readers on the live site only: local and preview builds share the production database. */
export function countsAsView(headers: Headers, env: string | undefined = process.env.VERCEL_ENV): boolean {
    return env === "production" && !userAgent({ headers }).isBot;
}

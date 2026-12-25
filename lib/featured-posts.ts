/**
 * The posts shown on the homepage, in order. Chosen by hand for a strong story, title and cover; to change
 * them, edit this list. A slug that isn't published is skipped and the newest post takes its place.
 */
export const FEATURED_POST_SLUGS = [
    "how-to-find-all-accounts-linked-to-your-email",
    "forgotten-online-store-account-credit-card",
    "find-unused-gift-cards-forgotten-subscriptions-inbox",
];

/** Featured posts in list order, topped up with the newest others so there are always `limit` cards. */
export function pickFeatured<T extends { slug: string }>(featured: T[], latest: T[], limit: number): T[] {
    const inOrder = FEATURED_POST_SLUGS.flatMap((slug) => featured.filter((p) => p.slug === slug));
    const others = latest.filter((p) => !inOrder.some((f) => f.slug === p.slug));
    return [...inOrder, ...others].slice(0, limit);
}

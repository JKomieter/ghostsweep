// Single source of truth for testimonials shown on the marketing site and billing page.
// Only real users, quoted word for word with their permission. To add one, append an entry:
// the layout switches from a single centered card to a grid once there are two or more.

export type Testimonial = {
    /** The quote, exactly as the person wrote it (no surrounding quotation marks). */
    quote: string;
    name: string;
    /** Optional profile link for the name (e.g. LinkedIn). Opens in a new tab. */
    nameUrl?: string;
    /** Role line under the name, e.g. "Owner of PlanIT". */
    title: string;
    /** Part of `title` to turn into a link. If omitted while `titleUrl` is set, the whole title is linked. */
    titleLinkText?: string;
    titleUrl?: string;
    /** Relationship disclosure shown visibly next to the title, e.g. "Joel's employer". */
    disclosure?: string;
    /** Optional headshot (without one, an initial is shown). Use a /public path or a host allowed in next.config.ts images.remotePatterns. */
    avatarUrl?: string;
};

export const TESTIMONIALS: Testimonial[] = [
    {
        quote: "GhostSweep scans your inbox and shows you every account you've signed up for, which ones were breached, and where you're wasting money. It's a valuable security tool, and Joel keeps shipping what users ask for.",
        name: "Ari Milner",
        nameUrl: "https://www.linkedin.com/in/arimilner/",
        title: "Owner of PlanIT",
        titleLinkText: "PlanIT",
        titleUrl: "https://planitinnovate.com/",
        disclosure: "Joel's employer",
        avatarUrl: "https://znlaksqttxokoeavwqjf.supabase.co/storage/v1/object/public/news/1745310322918.jpeg",
    },
    {
        quote: "The user experience and user interface continue to be easy to use.",
        name: "Leo",
        title: "GhostSweep user",
    },
];

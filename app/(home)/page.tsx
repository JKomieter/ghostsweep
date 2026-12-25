import type { Metadata } from "next";
import HomePageClient from "./_components/home-page-client";
import FeaturedBlogs from "./_components/featured-blogs";

// Statically render the homepage and refresh it (and its featured posts) hourly.
export const revalidate = 3600;

const title = "Find Old Accounts Linked to Your Email | GhostSweep";
const description =
    "Find old and forgotten accounts linked to your Gmail or Outlook, check them for breaches, and delete what you don't need. Start with a free scan.";
const image = "https://znlaksqttxokoeavwqjf.supabase.co/storage/v1/object/public/news/ghost-svgrepo-com.png";

// openGraph and twitter replace the root layout's objects (they aren't merged), so they're complete here.
export const metadata: Metadata = {
    title: { absolute: title },
    description,
    alternates: { canonical: "https://www.ghostsweep.com" },
    openGraph: {
        title,
        description,
        url: "https://www.ghostsweep.com",
        type: "website",
        siteName: "GhostSweep",
        locale: "en_US",
        images: [{ url: image, width: 1200, height: 630, alt: "GhostSweep", type: "image/png" }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image], creator: "@ghostsweep" },
};

export default function HomePage() {
    return <HomePageClient featuredBlogs={<FeaturedBlogs />} />;
}

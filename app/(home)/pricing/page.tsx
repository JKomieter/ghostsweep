import type { Metadata } from "next";
import PricingSection from "../_components/pricing-section";
import SiteFooter from "../_components/site-footer";
import { ANNUAL_MONTHLY_EQUIVALENT, PAID_PLANS } from "@/lib/plans";

const URL = "https://www.ghostsweep.com/pricing";
const title = "Pricing: Free Scan, Buster Pass and Pro | GhostSweep";
const description = `Start with a free scan of your Gmail or Outlook. Buster Pass is ${PAID_PLANS.buster.price} once for a full cleanup. Pro is ${PAID_PLANS.pro.price}/month or ${PAID_PLANS.sentinel.price}/year (${ANNUAL_MONTHLY_EQUIVALENT}).`;

export const metadata: Metadata = {
    title,
    description,
    alternates: { canonical: URL },
    openGraph: { title, description, url: URL, type: "website" },
    twitter: { card: "summary_large_image", title, description },
};

// Prices come from lib/plans.ts, so the page is fully static.
export const dynamic = "force-static";

export default function PricingPage() {
    return (
        <main className="pt-16">
            <PricingSection headingAs="h1" />
            <SiteFooter />
        </main>
    );
}

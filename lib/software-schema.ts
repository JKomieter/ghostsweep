// SoftwareApplication JSON-LD for the homepage. Offers come from lib/plans.ts, so they can't drift from
// the pricing page. No ratings or reviews.
import { FREE_PLAN, PAID_PLANS, PRICES_USD } from "./plans";

const SITE = "https://www.ghostsweep.com";
const PRICING_URL = `${SITE}/pricing`;

const offer = (name: string, price: number, billing?: { duration: "P1M" | "P1Y"; unitCode: "MON" | "ANN" }) => ({
    "@type": "Offer",
    name,
    price: price.toFixed(2),
    priceCurrency: "USD",
    url: PRICING_URL,
    ...(billing && {
        priceSpecification: {
            "@type": "UnitPriceSpecification",
            price: price.toFixed(2),
            priceCurrency: "USD",
            billingDuration: billing.duration,
            unitCode: billing.unitCode,
        },
    }),
});

export const softwareApplicationSchema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "GhostSweep",
    url: SITE,
    description:
        "Find old and forgotten accounts linked to your Gmail or Outlook, check them for breaches, and delete what you don't need.",
    applicationCategory: "SecurityApplication",
    operatingSystem: "Web",
    image: "https://znlaksqttxokoeavwqjf.supabase.co/storage/v1/object/public/news/ghost-svgrepo-com.png",
    publisher: { "@type": "Organization", name: "GhostSweep", url: SITE },
    offers: [
        offer(FREE_PLAN.name, PRICES_USD.free),
        offer(PAID_PLANS.buster.name, PRICES_USD.buster),
        offer("Pro Monthly", PRICES_USD.pro, { duration: "P1M", unitCode: "MON" }),
        offer(PAID_PLANS.sentinel.name, PRICES_USD.sentinel, { duration: "P1Y", unitCode: "ANN" }),
    ],
};

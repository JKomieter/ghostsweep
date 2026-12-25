// Copy for /saymine-alternative. The FAQ on the page and its structured data both come from FAQS, so they
// always match. Every product claim here must stay true (see /security and the homepage FAQ).
import { FREE_PLAN } from "@/lib/plans";

const freeFeatures = FREE_PLAN.features
    .filter((f) => !f.locked)
    .map((f) => f.text.charAt(0).toLowerCase() + f.text.slice(1))
    .join("; ");

export const FAQS = [
    {
        q: "What happened to SayMine?",
        a: "SayMine's website says its consumer app is now part of McAfee.",
    },
    {
        q: "Is GhostSweep connected to SayMine or McAfee?",
        a: "No. GhostSweep is an independent product.",
    },
    {
        q: "Can I move my SayMine data to GhostSweep?",
        a: "There's no direct import. Run a new scan and GhostSweep will look for accounts tied to your inbox.",
    },
    {
        q: "Does GhostSweep delete every account for me?",
        a: "Not every one. If a company accepts requests by email, GhostSweep can send one after you approve it. For others, you get the deletion page and steps.",
    },
    {
        q: "Is it free?",
        a: `Yes, there's a free plan. It includes: ${freeFeatures}.`,
    },
];

export const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
};

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Blog | Privacy Tips, Security Insights & Digital Footprint Management | GhostSweep",
  description: "Read expert articles on data privacy, digital security, email safety, and managing your online accounts. Stay informed about protecting your digital presence.",
  keywords: [
    "privacy blog",
    "security tips",
    "email security",
    "data privacy",
    "digital footprint",
    "account management",
    "privacy guides",
    "cybersecurity",
    "online privacy",
    "data protection",
    "forgotten accounts",
  ],
  openGraph: {
    title: "Blog | Privacy Tips & Digital Security Insights | GhostSweep",
    description: "Expert articles on data privacy, security, and managing your digital footprint.",
    url: "https://www.ghostsweep.com/blogs",
    type: "website",
    images: [
      {
        url: "https://www.ghostsweep.com/share-image.png",
        width: 1200,
        height: 630,
        alt: "GhostSweep Blog",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Blog | Privacy & Security Tips | GhostSweep",
    description: "Expert insights on protecting your privacy and managing your digital presence.",
    images: ["https://www.ghostsweep.com/share-image.png"],
  },
  alternates: {
    canonical: "https://www.ghostsweep.com/blogs",
  },
};

export default function BlogsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}

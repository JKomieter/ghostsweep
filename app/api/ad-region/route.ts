import { geolocation } from "@vercel/functions";
import { NextResponse } from "next/server";
import { adPixelsAllowedIn } from "@/lib/ad-region";

// Tells the browser whether ad pixels (Meta, Reddit) may load for this visitor's region.
// Answers only yes/no: the country itself isn't returned or stored.
export async function GET(request: Request) {
    const isProduction = process.env.NODE_ENV === "production";
    // Local testing only: DEV_GEO_COUNTRY=DE pretends to be a visitor from that country
    const country = geolocation(request).country ?? (isProduction ? undefined : process.env.DEV_GEO_COUNTRY);

    return NextResponse.json(
        { allowed: adPixelsAllowedIn(country, isProduction) },
        { headers: { "Cache-Control": "private, no-store" } }
    );
}

import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { clampCount } from "@/lib/share";

// 1200×630 social card for /share links. Shows only a count, never anything identifying.
export async function GET(req: NextRequest) {
    const n = clampCount(req.nextUrl.searchParams.get("n"));

    return new ImageResponse(
        (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    padding: "72px 80px",
                    background: "#12382c",
                    color: "#ffffff",
                    fontFamily: "sans-serif",
                }}
            >
                <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 36, color: "#ffffff", fontWeight: 600 }}>
                    <svg width="42" height="46" viewBox="5 6 49 54">
                        <path fill="#cfe3da" fillRule="evenodd" d="M12 28a20 20 0 0 1 40 0v29c-5.500 0-9-2-12-5-3.500-3.500-8-3-12 .5-5 4.300-13 5.500-21 3 4-2.500 5-6 5-10.500ZM22.5 28a3 4.2 0 1 0 6 0a3 4.2 0 1 0 -6 0ZM35.5 28a3 4.2 0 1 0 6 0a3 4.2 0 1 0 -6 0Z" />
                    </svg>
                    GhostSweep
                </div>
                <div style={{ display: "flex", flexDirection: "column" }}>
                    <div style={{ fontSize: 44, color: "#cfe3da" }}>I had</div>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 28 }}>
                        <span style={{ fontSize: 200, fontWeight: 800, lineHeight: 1, color: "#ffffff" }}>
                            {n.toLocaleString("en-US")}
                        </span>
                        <span style={{ fontSize: 64, fontWeight: 700 }}>ghost account{n === 1 ? "" : "s"}</span>
                    </div>
                    <div style={{ marginTop: 24, fontSize: 34, color: "#cfe3da" }}>
                        Old sign-ups still holding my data.
                    </div>
                </div>
                <div style={{ display: "flex", fontSize: 30, color: "#cfe3da" }}>Find yours free at ghostsweep.com</div>
            </div>
        ),
        { width: 1200, height: 630 }
    );
}

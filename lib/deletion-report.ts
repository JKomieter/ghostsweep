// The deletion report (Pro): a PDF record of every deletion request GhostSweep sent for the user — who it
// went to, from which address, when, the legal deadline, follow-ups, replies and the outcome. Proof the
// user asked, for a complaint to a regulator. Built from what deletion_requests already holds: no email
// bodies. Server only (GET /api/deletion_requests/report).
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { JURISDICTION_LABEL, type Jurisdiction } from "@/lib/deletion-request-template";
import { REPLY_LABEL, STATUS_META, isV2 } from "@/lib/deletion-status";

export type ReportRequest = {
    service_name: string;
    domain: string | null;
    status: string;
    flow_version: number | null;
    sender_email: string | null;
    receiver_email: string | null;
    created_at: string | null;
    sent_at: string | null;
    jurisdiction: string | null;
    legal_due_at: string | null;
    follow_up_count: number | null;
    last_follow_up_at: string | null;
    last_reply_at: string | null;
    last_reply_category: string | null;
    completed_at: string | null;
    no_reply_at: string | null;
};

export type ReportSummary = { total: number; deleted: number; waiting: number; refused: number; noReply: number; other: number };

const WAITING = new Set(["queued", "sent", "received", "needs_verification", "in_progress"]);

export function summarise(requests: ReportRequest[]): ReportSummary {
    const s: ReportSummary = { total: requests.length, deleted: 0, waiting: 0, refused: 0, noReply: 0, other: 0 };
    for (const r of requests) {
        if (r.status === "completed") s.deleted++;
        else if (r.status === "refused") s.refused++;
        else if (r.status === "no_reply") s.noReply++;
        else if (WAITING.has(r.status)) s.waiting++;
        else s.other++;
    }
    return s;
}

/** "12 December 2026" in UTC, so the PDF reads the same wherever it's generated. */
function day(iso: string | null): string | null {
    if (!iso) return null;
    const d = new Date(iso);
    return isNaN(d.getTime()) ? null : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** The lines shown for one request, label then value; rows without a value are left out. */
export function requestLines(r: ReportRequest): [string, string][] {
    const status = (isV2(r) && r.status === "sent" ? "Waiting for a reply" : STATUS_META[r.status]?.label) ?? r.status;
    const law = r.jurisdiction && r.jurisdiction in JURISDICTION_LABEL ? JURISDICTION_LABEL[r.jurisdiction as Jurisdiction] : null;
    const rows: [string, string | null][] = [
        ["Status", status],
        ["Sent", day(r.sent_at) ?? (r.status === "queued" ? "Not yet (queued)" : null)],
        ["From", r.sender_email],
        ["To", r.receiver_email],
        ["Legal basis", law],
        ["Response due", day(r.legal_due_at)],
        ["Follow-up sent", (r.follow_up_count ?? 0) > 0 ? day(r.last_follow_up_at) ?? "Yes" : null],
        ["Last reply", r.last_reply_at ? `${day(r.last_reply_at)}${r.last_reply_category ? ` (${REPLY_LABEL[r.last_reply_category] ?? r.last_reply_category})` : ""}` : null],
        ["Deleted", day(r.completed_at)],
        ["Marked no reply", day(r.no_reply_at)],
    ];
    return rows.filter((row): row is [string, string] => !!row[1]);
}

// The standard PDF fonts only cover Windows-1252: swap common punctuation for ASCII and anything else for "?"
const REPLACEMENTS: Record<string, string> = { "\u2018": "'", "\u2019": "'", "\u201C": '"', "\u201D": '"', "\u2013": "-", "\u2014": "-", "\u2026": "...", "\u00A0": " " };
export function pdfSafe(text: string): string {
    return [...text.normalize("NFC")]
        .map((ch) => REPLACEMENTS[ch] ?? (ch.charCodeAt(0) < 32 ? " " : ch.charCodeAt(0) <= 255 ? ch : "?"))
        .join("");
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const words = pdfSafe(text).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = "";
    for (const w of words) {
        const next = line ? `${line} ${w}` : w;
        if (font.widthOfTextAtSize(next, size) <= width) line = next;
        else {
            if (line) lines.push(line);
            // A single word wider than the line (a long address): cut it
            let rest = w;
            while (font.widthOfTextAtSize(rest, size) > width && rest.length > 1) {
                let cut = rest.length - 1;
                while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--;
                lines.push(rest.slice(0, cut));
                rest = rest.slice(cut);
            }
            line = rest;
        }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [""];
}

export async function buildDeletionReport(input: {
    accountEmail: string | null;
    fullName: string | null;
    generatedAt: Date;
    requests: ReportRequest[];
}): Promise<Uint8Array> {
    const pdf = await PDFDocument.create();
    pdf.setTitle("GhostSweep deletion report");
    pdf.setCreator("GhostSweep");
    pdf.setCreationDate(input.generatedAt);
    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

    const W = 595.28, H = 841.89, M = 50; // A4
    const text = rgb(0.1, 0.1, 0.1), muted = rgb(0.42, 0.42, 0.42), rule = rgb(0.85, 0.85, 0.85);
    let page: PDFPage = pdf.addPage([W, H]);
    let y = H - M;

    const ensure = (h: number) => {
        if (y - h < M) {
            page = pdf.addPage([W, H]);
            y = H - M;
        }
    };
    const write = (s: string, opts: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; x?: number; width?: number; gap?: number } = {}) => {
        const font = opts.font ?? regular, size = opts.size ?? 10, x = opts.x ?? M;
        const lines = wrap(s, font, size, opts.width ?? W - M - x);
        lines.forEach((line, i) => {
            ensure(size + 4);
            page.drawText(line, { x, y: y - size, size, font, color: opts.color ?? text });
            y -= size + (i === lines.length - 1 ? opts.gap ?? 4 : 4);
        });
    };

    write("Deletion report", { font: bold, size: 20, gap: 8 });
    write(
        [input.fullName, input.accountEmail].filter(Boolean).join(" · ") || "Your GhostSweep account",
        { color: muted },
    );
    write(`Generated ${day(input.generatedAt.toISOString())} by GhostSweep`, { color: muted, gap: 14 });

    const s = summarise(input.requests);
    write(
        `${s.total} request${s.total === 1 ? "" : "s"}: ${s.deleted} deleted, ${s.waiting} waiting, ${s.refused} refused, ${s.noReply} with no reply` +
            (s.other ? `, ${s.other} other` : "") + ".",
        { font: bold, size: 11, gap: 6 },
    );
    write(
        "Each request below was sent by email from the address shown, on the date shown. GhostSweep keeps the dates, " +
            "addresses and the outcome; the emails themselves are in that mailbox's Sent folder.",
        { color: muted, size: 9, gap: 16 },
    );

    if (input.requests.length === 0) write("No deletion requests yet.");

    for (const r of input.requests) {
        const lines = requestLines(r);
        ensure(28 + lines.length * 14);
        page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: rule });
        y -= 10;
        write(r.service_name + (r.domain ? `  (${r.domain})` : ""), { font: bold, size: 12, gap: 6 });
        for (const [label, value] of lines) {
            const top = y;
            write(label, { color: muted, size: 9, width: 100 });
            const after = y;
            y = top;
            write(value, { x: M + 110, size: 9 });
            y = Math.min(y, after);
        }
        y -= 8;
    }

    return pdf.save();
}

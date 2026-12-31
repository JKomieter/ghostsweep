"use client";

// Where the visit ends: when the next scan is, and a reminder in the user's own calendar. We send very
// little email (lib/email), so this is how someone on the free plan remembers their monthly scan.
import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { Panel } from "@/components/app/surface";
import { Button } from "@/components/ui/button";
import { trackFunnel } from "@/lib/analytics";
import { calendarFile, googleCalendarUrl } from "@/lib/scan-reminder";
import { useWhatsNew } from "./whats_new";

const ADDED_KEY = "gs_scan_reminder_added";

function reminderAdded(): boolean {
    try {
        return localStorage.getItem(ADDED_KEY) === "1";
    } catch {
        return false;
    }
}

function downloadReminder() {
    const url = URL.createObjectURL(new Blob([calendarFile(new Date())], { type: "text/calendar" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "ghostsweep-monthly-scan.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export default function NextScan() {
    const { data } = useWhatsNew();
    const [justAdded, setJustAdded] = useState(false);

    const scan = data?.scan;
    // Pro inboxes are scanned for them; while a scan runs its own banner says so
    if (!scan || scan.state === "unlimited" || scan.state === "running") return null;

    const added = justAdded || reminderAdded();
    const onAdd = (calendar: "google" | "file") => {
        trackFunnel({ name: "scan_reminder_added", props: { calendar } });
        try {
            localStorage.setItem(ADDED_KEY, "1");
        } catch {
            // Storage blocked: the reminder still works, we just offer it again next time
        }
        setJustAdded(true);
    };

    const title = scan.nextAt
        ? `Your next free scan is on ${new Date(scan.nextAt).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}`
        : scan.left !== null
          ? `You have ${scan.left} scan${scan.left === 1 ? "" : "s"} left`
          : "You get a free scan every month";

    return (
        <Panel>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                    <h2 className="font-medium text-foreground">{title}</h2>
                    <p className="max-w-xl text-sm text-foreground/60">
                        {added
                            ? "A scan checks the email that's arrived since your last one for new accounts and gift cards."
                            : "A scan checks the email that's arrived since your last one for new accounts and gift cards. Add a monthly reminder to your calendar so you don't have to remember."}
                    </p>
                </div>
                {!added && (
                    <div className="flex shrink-0 flex-wrap gap-2">
                        <Button asChild variant="outline" size="sm">
                            <a href={googleCalendarUrl(new Date())} target="_blank" rel="noopener noreferrer" onClick={() => onAdd("google")}>
                                <CalendarPlus className="h-4 w-4" /> Google Calendar
                            </a>
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => { downloadReminder(); onAdd("file"); }}>
                            <CalendarPlus className="h-4 w-4" /> Apple or Outlook
                        </Button>
                    </div>
                )}
            </div>
        </Panel>
    );
}

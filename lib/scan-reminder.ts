// A monthly reminder the user puts in their own calendar. It's the way back to the app for people who
// don't want email from us, and we never know their calendar. Safe for client components.

const TITLE = "Run my monthly GhostSweep scan";
const DETAILS = "Check for new accounts, breaches and gift cards: https://www.ghostsweep.com/dashboard?utm_source=calendar";

const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");

/**
 * The 2nd of next month. The free scan resets on the 1st in UTC, which is still the day before in
 * some places and already the morning of the 1st in others; by the 2nd it has reset everywhere.
 */
export function firstReminder(now: Date): Date {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 2));
}

const dayAfter = (d: Date) => new Date(d.getTime() + 86_400_000);

export function googleCalendarUrl(now: Date): string {
    const start = firstReminder(now);
    const params = new URLSearchParams({
        action: "TEMPLATE",
        text: TITLE,
        dates: `${ymd(start)}/${ymd(dayAfter(start))}`,
        recur: "RRULE:FREQ=MONTHLY",
        details: DETAILS,
    });
    return `https://calendar.google.com/calendar/render?${params}`;
}

/** The same reminder as a file for Apple Calendar, Outlook and others. */
export function calendarFile(now: Date): string {
    const start = firstReminder(now);
    return [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//GhostSweep//Monthly scan//EN",
        "BEGIN:VEVENT",
        "UID:monthly-scan@ghostsweep.com",
        `DTSTAMP:${now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "")}`,
        `DTSTART;VALUE=DATE:${ymd(start)}`,
        `DTEND;VALUE=DATE:${ymd(dayAfter(start))}`,
        "RRULE:FREQ=MONTHLY",
        `SUMMARY:${TITLE}`,
        // Lines over 75 bytes are folded: a line break, then a space
        ...`DESCRIPTION:${DETAILS}`.match(/.{1,70}/g)!.map((part, i) => (i ? ` ${part}` : part)),
        "TRANSP:TRANSPARENT",
        "END:VEVENT",
        "END:VCALENDAR",
        "",
    ].join("\r\n");
}

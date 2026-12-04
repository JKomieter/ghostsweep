// "This didn't work" reports on deletion steps. Mirrors the reason check in public.playbook_reports.
export const PLAYBOOK_REPORT_REASONS = ["link_broken", "no_delete_option", "email_bounced", "steps_wrong", "other"] as const;

export type PlaybookReportReason = (typeof PLAYBOOK_REPORT_REASONS)[number];

export const PLAYBOOK_REPORT_LABELS: Record<PlaybookReportReason, string> = {
    link_broken: "The deletion link is broken or goes somewhere else",
    no_delete_option: "There's no option to delete the account",
    email_bounced: "The deletion email bounced or got no real answer",
    steps_wrong: "The steps don't match what I see",
    other: "Something else",
};

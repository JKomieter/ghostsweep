// "Delete All Scanned Data" (Settings): exactly what it removes and what it leaves, in one place, so
// the confirmation dialog, the route and the database function can't drift apart.
// tests/delete-scanned-data.test.mjs checks the migration deletes every table listed here.

/** Tables cleared for the user by public.delete_scanned_data (supabase/migrations/…_delete_scanned_data.sql) */
export const SCANNED_TABLES = [
    "value_feedback",
    "subscription_price_changes",
    "user_new_account_alerts",
    "user_breaches",
    "found_values",
    "user_services", // also removes deletion_requests (they belong to an account)
    "sweep_metrics",
    "sweep_events",
    "shadow_profiles",
    "shadow_scans",
    "user_selectors",
    "user_security_scores",
    "ghost_reports",
    "user_notifications",
] as const;

/** What the user loses, in plain English (shown before they confirm) */
export const DELETED_ITEMS = [
    "Every account, newsletter and sender we found in your inbox, and their breach matches",
    "The known breaches listed for your email addresses",
    "Gift cards, credits, refunds, coupons and subscriptions we found (including codes and PINs)",
    "Your deletion requests and their status, because they belong to the accounts above",
    "Scan history, your Privacy Score, monthly Ghost Reports and notifications",
    "Identity Shadow results and the details you searched with",
    "Your downloadable Privacy Report",
    "Our cached analysis of your emails (kept to make rescans faster)",
] as const;

/** What stays, and for how long */
export const KEPT_ITEMS = [
    { what: "Your GhostSweep login and email address", howLong: "Until you delete your account" },
    { what: "Your connected inboxes", howLong: "Until you disconnect them. A new scan can read them again." },
    { what: "Your plan and billing history", howLong: "Until you delete your account. Stripe keeps payment records as the law requires." },
    { what: "How many scans you've used", howLong: "Until you delete your account, so deleting doesn't reset a free scan" },
    { what: "Your deletion-request details (name, country) and send consents", howLong: "Until you delete your account" },
    { what: "A log of when deletion emails were sent (no account names or contents)", howLong: "Until you delete your account" },
    { what: "Reports you sent us about wrong deletion instructions", howLong: "Until you delete your account" },
    { what: "Unsubscribe links saved on shared sender records (some contain a token tied to your address)", howLong: "Until the sender's record is updated or removed" },
    { what: "Anonymous \"recently found\" feed entries (a service name and amount, not linked to you)", howLong: "Indefinitely" },
    { what: "Server logs and error reports, which can include your email address", howLong: "Until they age out of our logging and error-tracking tools" },
    { what: "Database backups", howLong: "Until those backups expire on our backup schedule. We never restore deleted data from them." },
] as const;

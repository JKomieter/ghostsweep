import { CreditCard, FileText, Fingerprint, LayoutDashboard, Mail, Repeat, Settings, Users, Wallet } from "lucide-react";

/** The app's pages, for the menu and Quick Find. */
export const NAV_GROUPS = [
    {
        label: null,
        items: [{ label: "Overview", href: "/dashboard", icon: LayoutDashboard }],
    },
    {
        label: "Findings",
        items: [
            { label: "Accounts", href: "/dashboard/accounts", icon: Users },
            { label: "Identity Shadow", href: "/dashboard/identity-shadow", icon: Fingerprint },
            { label: "Subscriptions", href: "/dashboard/subscriptions", icon: Repeat },
            { label: "Newsletters", href: "/dashboard/newsletters", icon: Mail },
            { label: "Value Recovery", href: "/dashboard/value-recovery", icon: Wallet },
            { label: "Ghost Report", href: "/dashboard/ghost-report", icon: FileText },
        ],
    },
    {
        label: "Account",
        items: [
            { label: "Settings", href: "/dashboard/settings", icon: Settings },
            { label: "Billing", href: "/dashboard/billing", icon: CreditCard },
        ],
    },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

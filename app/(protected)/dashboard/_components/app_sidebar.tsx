"use client";

import Link from "next/link";
import { logout } from "@/utils/client-logout";
import { Menu, X, LayoutDashboard, LogOut, Fingerprint, Users, Repeat, Mail, Wallet, Settings, CreditCard, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import useGetUser from "@/hooks/use-get-user";

const navGroups = [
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

export default function SlidingSidebar() {
    const [open, setOpen] = useState(false);
    const pathname = usePathname();

    const {data: user} = useGetUser();

    const isSelected = (path: string) =>
        path === "/dashboard" ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);

    const handleLogout = async () => {
        try {
            await logout();
        } catch (error) {
            console.error("Failed to log out. Please try again.", error);
            toast.error("Failed to log out. Please try again.");
        }
    };

    return (
        <>
            {/* Trigger Button */}
            <Button variant="ghost" size="icon" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)} className="text-foreground/70 hover:text-foreground">
                <Menu className="h-[18px] w-[18px]" />
            </Button>

            {/* Backdrop */}
            <div
                className={`fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px] transition-opacity duration-200 ${
                    open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
                }`}
                onClick={() => setOpen(false)}
                aria-hidden
            />

            {/* Sidebar */}
            <aside
                className={`fixed inset-y-0 left-0 z-50 flex h-screen w-72 max-w-[85vw] flex-col border-r border-border bg-background shadow-[0_0_40px_rgba(0,0,0,0.08)] transition-transform duration-200 ease-out ${
                    open ? "translate-x-0" : "-translate-x-full"
                }`}
                aria-label="Main menu"
            >
                {/* Header */}
                <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-5">
                    <span className="text-[17px] font-semibold tracking-tight text-foreground">GhostSweep</span>
                    <button
                        onClick={() => setOpen(false)}
                        aria-label="Close menu"
                        className="-mr-1.5 rounded-md p-1.5 text-foreground/55 transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                {/* Signed-in user */}
                <div className="border-b border-border px-5 py-4">
                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/45">Signed in as</p>
                    <p className="mt-1 truncate text-sm text-foreground">{user?.email}</p>
                </div>

                {/* Nav */}
                <nav className="flex flex-1 flex-col overflow-y-auto px-3 py-4">
                    <div className="space-y-6">
                        {navGroups.map((group) => (
                            <div key={group.label ?? "main"} className="space-y-0.5">
                                {group.label && (
                                    <p className="px-3 pb-2 text-xs font-medium uppercase tracking-[0.12em] text-foreground/45">{group.label}</p>
                                )}
                                {group.items.map((item) => {
                                    const Icon = item.icon;
                                    const active = isSelected(item.href);
                                    return (
                                        <Link
                                            key={item.href}
                                            href={item.href}
                                            onClick={() => setOpen(false)}
                                            aria-current={active ? "page" : undefined}
                                            className={cn(
                                                "flex items-center gap-3 rounded-lg px-3 py-2 text-[15px] transition-colors",
                                                active
                                                    ? "bg-foreground/[0.06] font-medium text-foreground"
                                                    : "text-foreground/65 hover:bg-foreground/[0.035] hover:text-foreground"
                                            )}
                                        >
                                            <Icon className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "text-foreground/40")} />
                                            <span>{item.label}</span>
                                        </Link>
                                    );
                                })}
                            </div>
                        ))}
                    </div>

                    {/* Logout - Bottom */}
                    <div className="mt-auto border-t border-border pt-3">
                        <button
                            onClick={handleLogout}
                            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[15px] text-foreground/65 transition-colors hover:bg-foreground/[0.035] hover:text-foreground"
                        >
                            <LogOut className="h-4 w-4 shrink-0 text-foreground/40" />
                            <span>Log out</span>
                        </button>
                    </div>
                </nav>
            </aside>
        </>
    );
}

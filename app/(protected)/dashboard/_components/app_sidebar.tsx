"use client";

import Link from "next/link";
import { logout } from "@/utils/client-logout";
import { useQueryClient } from "@tanstack/react-query";
import { Menu, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import useGetUser from "@/hooks/use-get-user";
import { loadPageEarly } from "./dashboard_queries";
import { NAV_GROUPS } from "./nav_items";
import { useEarlyLoad } from "./use_early_load";

/** The page links, shared by the slide-in menu and the one that's always there on wide screens. */
function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
    const pathname = usePathname();
    const queryClient = useQueryClient();
    const earlyLoad = useEarlyLoad();
    const isSelected = (path: string) =>
        path === "/dashboard" ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
    return (
        <div className="space-y-6">
            {NAV_GROUPS.map((group) => (
                <div key={group.label ?? "main"} className="space-y-0.5">
                    {group.label && (
                        <p className="px-3 pb-2 text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">{group.label}</p>
                    )}
                    {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = isSelected(item.href);
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={onNavigate}
                                {...earlyLoad(() => loadPageEarly(queryClient, item.href))}
                                aria-current={active ? "page" : undefined}
                                className={cn(
                                    "flex items-center gap-3 rounded-lg px-3 py-2 text-[15px] transition-colors",
                                    active
                                        ? "bg-foreground/[0.06] font-medium text-foreground"
                                        : "text-foreground/65 hover:bg-foreground/[0.035] hover:text-foreground"
                                )}
                            >
                                <Icon className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "text-foreground/60")} />
                                <span>{item.label}</span>
                            </Link>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}

/** Always there on wide screens, so moving between pages is one click. */
export function SideNav() {
    return (
        <aside aria-label="Main menu" className="fixed bottom-0 left-0 top-14 z-20 hidden w-60 flex-col overflow-y-auto border-r border-border bg-background px-3 py-5 xl:flex">
            <NavLinks />
        </aside>
    );
}

export default function SlidingSidebar() {
    const [open, setOpen] = useState(false);
    const {data: user} = useGetUser();

    const handleLogout = async () => {
        try {
            await logout();
        } catch (error) {
            console.error("Failed to log out. Please try again.", error);
            toast.error("Failed to log out. Please try again.");
        }
    };

    // Sheet opens at the end of the page. Inside the header, its blur kept the click-outside layer to the top bar,
    // so clicking the page didn't close the menu.
    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Open menu" className="text-foreground/70 hover:text-foreground xl:hidden">
                    <Menu className="h-[18px] w-[18px]" />
                </Button>
            </SheetTrigger>

            <SheetContent
                side="left"
                aria-describedby={undefined}
                className="w-72 max-w-[85vw] gap-0 border-border data-[state=closed]:duration-200 data-[state=open]:duration-200 sm:max-w-[85vw]"
            >
                {/* Header */}
                <div className="flex h-14 shrink-0 items-center border-b border-border px-5">
                    <SheetTitle className="text-[17px] tracking-tight">GhostSweep</SheetTitle>
                </div>

                {/* Signed-in user */}
                <div className="border-b border-border px-5 py-4">
                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/60">Signed in as</p>
                    <p className="mt-1 truncate text-sm text-foreground">{user?.email}</p>
                </div>

                {/* Nav */}
                <nav className="flex flex-1 flex-col overflow-y-auto px-3 py-4">
                    <NavLinks onNavigate={() => setOpen(false)} />

                    {/* Logout - Bottom */}
                    <div className="mt-auto border-t border-border pt-3">
                        <button
                            onClick={handleLogout}
                            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[15px] text-foreground/65 transition-colors hover:bg-foreground/[0.035] hover:text-foreground"
                        >
                            <LogOut className="h-4 w-4 shrink-0 text-foreground/60" />
                            <span>Log out</span>
                        </button>
                    </div>
                </nav>
            </SheetContent>
        </Sheet>
    );
}

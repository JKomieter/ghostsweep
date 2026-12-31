"use client"

import { Button } from "@/components/ui/button";
import { connectInboxUrl } from "@/lib/connect-inbox";
import { logout } from "@/utils/client-logout";
import { Logo } from "@/svgs";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Settings, HelpCircle, LogOut, ChevronDown, Plus, FileText, Lock, Search, Star } from "lucide-react";
import { GmailLogo, OutLookLogo } from "@/svgs";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    DropdownMenuSeparator,
    DropdownMenuLabel,
} from "@/components/ui/dropdown-menu"
import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { SupportModal } from "./support-modal";
import { DeletionFeedbackPrompt, FeedbackDialog } from "./scan_feedback_prompt";
import { toast } from "sonner";
import SlidingSidebar from "./app_sidebar";
import Notifications from "./notifications";
import { ThemeToggle } from "@/components/theme-toggle";
import { usePathname } from "next/navigation";
import useGetUser from "@/hooks/use-get-user";
import { usePrivacyReport } from "@/hooks/use-privacy-report";
import { isPaidPlan, planDisplayName, type PlanResponse } from "@/lib/plans";
import { usePaywall } from "./upgrade_paywall";
import { Pill } from "@/components/app/surface";


type LatestSweepResponse = {
    sweepId: string | null;
    status: "pending" | "processing" | "completed" | "failed" | "cancelled" | null;
    progress?: number | null;
    phaseLabel?: string | null;
    phaseStep?: number | null;
    phaseCount?: number | null;
    messagesProcessed?: number | null;
    startedAt?: string | null;
};


const QuickFind = dynamic(() => import("./quick_find"), { ssr: false });
const noSubscribe = () => () => {};

export default function Header() {
    const [openFind, setOpenFind] = useState(false)
    const isMac = useSyncExternalStore(noSubscribe, () => /Mac|iPhone|iPad/.test(navigator.platform), () => true)
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
            e.preventDefault();
            setOpenFind((o) => !o);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    const [openSupport, setOpenSupport] = useState(false)
    const [openFeedback, setOpenFeedback] = useState(false)
    const [currentTime, setCurrentTime] = useState(() => Date.now())
    const {data: user} = useGetUser()
    const { openPaywall } = usePaywall()

    const pathname = usePathname();

    const { data, status } = useQuery({
        queryKey: ['plan'],
        queryFn: async (): Promise<PlanResponse> => {
            const res = await fetch('/api/plan', {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            });

            if (!res.ok) {
                throw new Error('Failed to fetch plan data');
            }

            return res.json();
        },
    })

    const userEmail = user?.email ?? '';
    const userInitials = userEmail ? userEmail.slice(0, 2).toUpperCase() : 'GS';

    // Latest sweep status (for header progress outside dashboard)
    const { data: latestSweep } = useQuery({
        queryKey: ["latestSweep", "header"],
        queryFn: async (): Promise<LatestSweepResponse> => {
            const res = await fetch("/api/sweep/status/latest");
            if (!res.ok) throw new Error("Failed to fetch latest sweep");
            return res.json();
        },
        refetchInterval: (query) => {
            const data = query.state.data as LatestSweepResponse | undefined;
            if (!data) return false;
            return data.status === "pending" || data.status === "processing" || data.status === "cancelled"
                ? 5000
                : false;
        },
        refetchOnWindowFocus: true,
    });

    const isInProgress = latestSweep?.status === "pending" || latestSweep?.status === "processing";

    const elapsedMinutes = useMemo(() => {
        if (!latestSweep?.startedAt) return 0;
        const elapsed = currentTime - new Date(latestSweep.startedAt).getTime();
        return Math.floor(elapsed / 60000);
    }, [latestSweep, currentTime]);

    useEffect(() => {
        if (!latestSweep?.startedAt) return;

        const interval = setInterval(() => {
            setCurrentTime(Date.now());
        }, 10000); // Update every 10 seconds

        return () => clearInterval(interval);
    }, [latestSweep?.startedAt]);

    const handleLogout = async () => {
        try {
            await logout()
        } catch (error) {
            console.error("Failed to log out. Please try again.", error)
            toast.error("Failed to log out. Please try again.")
        }
    }

    const isSubscriber = data?.current_plan === "pro" || data?.current_plan === "sentinel";
    const isBuster = data?.current_plan === "buster";
    const isBusterActive = isBuster && (data?.scan_credits_remaining ?? 0) > 0;
    const isBusterAudited = isBuster && (data?.scan_credits_remaining ?? 0) === 0;
    const isPaidUser = isPaidPlan(data?.current_plan);
    const plan = planDisplayName(data?.current_plan, data?.scan_credits_remaining);

    const { requestReport, downloadLatestReport, isGenerating: isReportGenerating, latestReport } = usePrivacyReport({
        enabled: isPaidUser,
        onUpgradeRequired: () => openPaywall("report"),
    })

    return (
        <div className={`relative flex ${isInProgress ? 'h-[100px]' : 'h-14'}`}>
            <div className="fixed left-0 top-0 z-20 flex h-14 w-full flex-1 items-center border-b border-border bg-background/85 px-3 backdrop-blur-md supports-[backdrop-filter]:bg-background/75 sm:px-4">
                <div className="flex flex-1 items-center justify-between gap-3 sm:px-2">
                    <div className="flex min-w-0 flex-row items-center gap-3">
                        <SlidingSidebar />
                        <Link href="/dashboard" className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            <Logo className="h-6 w-auto" />
                            <span className="hidden text-[17px] font-semibold tracking-tight text-foreground md:block">GhostSweep</span>
                        </Link>
                        {/* Plan Badge */}
                        <div className="hidden sm:block">
                            {status === 'pending' ? (
                                <div className="h-6 w-20 animate-pulse rounded-full bg-foreground/[0.06]" />
                            ) : (
                                <Pill
                                    tone={isSubscriber ? "success" : isBusterActive ? "warning" : "neutral"}
                                    icon={
                                        <span
                                            aria-hidden
                                            className={`h-1.5 w-1.5 rounded-full ${
                                                isSubscriber ? "bg-primary" : isBusterActive ? "bg-amber-500" : "bg-foreground/30"
                                            }`}
                                        />
                                    }
                                >
                                    {plan}
                                </Pill>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-row items-center gap-1 sm:gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setOpenFind(true)}
                            aria-label="Quick Find"
                            aria-keyshortcuts="Meta+K Control+K"
                            className="h-8 gap-2 bg-card px-2.5 text-[13px] font-normal text-foreground/60 lg:w-56 lg:justify-start"
                        >
                            <Search className="h-3.5 w-3.5" />
                            <span className="hidden lg:inline">Quick Find</span>
                            <kbd className="ml-auto hidden font-sans text-xs text-foreground/45 lg:inline">{isMac ? "⌘K" : "Ctrl K"}</kbd>
                        </Button>
                        <div className="flex items-center gap-1 sm:gap-2">
                            {status === 'success' && !isPaidUser && (
                                <Button onClick={() => openPaywall("generic")} size="sm" className="h-8 px-3 text-[13px] font-medium">
                                    Upgrade
                                </Button>
                            )}
                            {isBusterAudited && (
                                <Link href="/dashboard/billing?plan=pro">
                                    <Button size="sm" className="h-8 px-3 text-[13px] font-medium">
                                        Go unlimited
                                    </Button>
                                </Link>
                            )}

                            {/* Connect Account Dropdown */}
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="outline" size="sm" className="hidden h-8 gap-1.5 bg-card text-[13px] sm:flex">
                                        <Plus className="h-3.5 w-3.5" />
                                        Connect
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48">
                                    <DropdownMenuLabel className="text-xs text-muted-foreground">Connect Email Account</DropdownMenuLabel>
                                    <DropdownMenuSeparator />
                                    <a href={connectInboxUrl("gmail")}>
                                        <DropdownMenuItem className="cursor-pointer">
                                            <GmailLogo className="mr-2 h-4 w-4" />
                                            Add Gmail
                                        </DropdownMenuItem>
                                    </a>
                                    <a href={connectInboxUrl("outlook")}>
                                        <DropdownMenuItem className="cursor-pointer">
                                            <OutLookLogo className="mr-2 h-4 w-4" />
                                            Add Outlook
                                        </DropdownMenuItem>
                                    </a>
                                </DropdownMenuContent>
                            </DropdownMenu>
                            
                            <Link href="/dashboard/settings" aria-label="Settings">
                                <Button variant="ghost" size="icon" className="hidden text-foreground/55 hover:text-foreground sm:inline-flex">
                                    <Settings className="h-4 w-4" />
                                </Button>
                            </Link>
                            
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" className="h-9 gap-1.5 px-1.5 hover:bg-foreground/5" aria-label="Account menu">
                                        <div className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-muted">
                                            <span className="text-[10px] font-semibold tracking-wide text-foreground/75">{userInitials}</span>
                                        </div>
                                        <ChevronDown className="h-3 w-3 text-foreground/45" />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-56">
                                    <DropdownMenuLabel className="font-normal">
                                        <div className="flex flex-col space-y-0.5 py-0.5">
                                            <p className="truncate text-sm font-medium">{userEmail || 'User'}</p>
                                            <p className="text-xs text-foreground/55">{plan} plan</p>
                                        </div>
                                    </DropdownMenuLabel>
                                    <DropdownMenuSeparator />
                                    <Link href="/dashboard/settings">
                                        <DropdownMenuItem>
                                            <Settings className="mr-2 h-4 w-4" />
                                            Settings
                                        </DropdownMenuItem>
                                    </Link>
                                    <DropdownMenuItem onClick={() => setOpenSupport(true)}>
                                        <HelpCircle className="mr-2 h-4 w-4" />
                                        Help & Support
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => setOpenFeedback(true)}>
                                        <Star className="mr-2 h-4 w-4" />
                                        Rate GhostSweep
                                    </DropdownMenuItem>
                                    {!isPaidUser && (
                                        <DropdownMenuItem onClick={() => openPaywall("report")} className="cursor-pointer">
                                            <Lock className="mr-2 h-4 w-4" />
                                            Download Privacy Report
                                            <span className="ml-auto rounded-full bg-primary/[0.08] px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-primary">
                                                PRO
                                            </span>
                                        </DropdownMenuItem>
                                    )}
                                    {isPaidUser && latestReport && (
                                        <DropdownMenuItem
                                            onClick={downloadLatestReport}
                                            className="cursor-pointer"
                                        >
                                            <FileText className="mr-2 h-4 w-4" />
                                            Download Last Report
                                            {latestReport.generatedAt && (
                                                <span className="ml-auto text-xs opacity-60">
                                                    {new Date(latestReport.generatedAt).toLocaleDateString()}
                                                </span>
                                            )}
                                        </DropdownMenuItem>
                                    )}
                                    {isPaidUser && (
                                        <DropdownMenuItem
                                            onClick={requestReport}
                                            disabled={isReportGenerating}
                                            className="cursor-pointer"
                                        >
                                            <FileText className="mr-2 h-4 w-4" />
                                            {isReportGenerating ? "Generating report…" : latestReport ? "Regenerate Report" : "Generate Privacy Report"}
                                        </DropdownMenuItem>
                                    )}
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={() => handleLogout()} className="text-red-600 dark:text-red-400 focus:text-red-600 dark:focus:text-red-400">
                                        <LogOut className="mr-2 h-4 w-4" />
                                        Log out
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                        <ThemeToggle />
                        <Notifications />
                    </div>
                </div>
            </div>

            {/* Sweep progress banner - shown on ALL pages when sweep is in progress */}
            {isInProgress && latestSweep && (
                <div className="fixed left-0 top-14 w-full z-10">
                    <div className="relative mx-auto flex items-center justify-between gap-3 border-b border-border bg-background/90 px-4 py-2.5 text-sm text-foreground backdrop-blur-md sm:px-6 xl:pl-66">
                        <div className="flex min-w-0 items-center gap-3">
                            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                            <div className="flex min-w-0 flex-col sm:flex-row sm:items-center sm:gap-3">
                                <span className="truncate font-medium text-foreground">
                                    {latestSweep.phaseLabel ?? "Scanning your inbox…"}
                                </span>
                                <span className="truncate text-xs tabular-nums text-foreground/50 sm:text-sm">
                                    {[
                                        typeof latestSweep.messagesProcessed === "number" ? `${latestSweep.messagesProcessed.toLocaleString()} messages` : null,
                                        elapsedMinutes > 0 ? `${elapsedMinutes} min elapsed` : null,
                                    ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                </span>
                            </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                            {typeof latestSweep.progress === "number" && (
                                <div className="hidden items-center gap-2 sm:flex">
                                    <div className="h-1 w-28 overflow-hidden rounded-full bg-foreground/[0.07]">
                                        <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${latestSweep.progress}%` }} />
                                    </div>
                                    <span className="text-xs font-medium tabular-nums text-foreground/65">{latestSweep.progress}%</span>
                                </div>
                            )}
                            {pathname !== "/dashboard" && (
                                <Link href="/dashboard">
                                    <Button size="sm" variant="outline" className="h-7 bg-card text-xs">
                                        View details
                                    </Button>
                                </Link>
                            )}
                        </div>
                    </div>
                </div>
            )}
            {openFind && <QuickFind open onOpenChange={setOpenFind} />}
            <SupportModal open={openSupport} onOpenChangeAction={setOpenSupport} />
            <FeedbackDialog trigger="menu" open={openFeedback} onOpenChange={setOpenFeedback} />
            <DeletionFeedbackPrompt />
        </div>
    )
}
"use client";

// Quick Find (Cmd+K or Ctrl+K): jump to any account or page from anywhere in the app.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import ServiceLogo from "@/components/service-logo";
import { accountsQuery, DEFAULT_ACCOUNTS } from "./dashboard_queries";
import { NAV_ITEMS } from "./nav_items";

const SHOWN = 8;

export default function QuickFind({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent showCloseButton={false} className="top-[12vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl">
                <DialogTitle className="sr-only">Quick Find</DialogTitle>
                <DialogDescription className="sr-only">Search your accounts and pages</DialogDescription>
                <Finder close={() => onOpenChange(false)} />
            </DialogContent>
        </Dialog>
    );
}

// Its own component, so every opening starts with an empty search
function Finder({ close }: { close: () => void }) {
    const router = useRouter();
    const [text, setText] = useState("");
    const [search, setSearch] = useState("");
    useEffect(() => {
        const t = setTimeout(() => setSearch(text.trim()), 200);
        return () => clearTimeout(t);
    }, [text]);

    const { data, isError, isFetching } = useQuery({ ...accountsQuery({ ...DEFAULT_ACCOUNTS, search }), placeholderData: keepPreviousData, staleTime: 30_000 });
    const typed = text.trim().toLowerCase();
    // While the next search loads, only keep rows that still match what's typed
    const accounts = (data?.accounts ?? [])
        .filter((a) => search.toLowerCase() === typed || `${a.name ?? ""} ${a.domain ?? ""}`.toLowerCase().includes(typed))
        .slice(0, SHOWN);
    const pages = NAV_ITEMS.filter((i) => i.label.toLowerCase().includes(typed));
    const waiting = isFetching || search.toLowerCase() !== typed;

    const go = (href: string) => {
        close();
        router.push(href);
    };

    return (
        <Command shouldFilter={false} className="[&_[data-slot=command-input-wrapper]]:h-14 [&_[data-slot=command-input-wrapper]]:px-4">
            <CommandInput placeholder="Find an account or page" value={text} onValueChange={setText} className="text-base" />
            <CommandList className="max-h-[min(26rem,60vh)] p-1.5">
                {accounts.length > 0 && (
                    <CommandGroup heading={typed ? "Accounts" : "Riskiest accounts"}>
                        {accounts.map((a) => (
                            <CommandItem key={a.id} value={a.id} onSelect={() => go(`/dashboard/accounts/${a.id}`)} className="gap-3 px-2.5 py-2.5">
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-background">
                                    <ServiceLogo src={a.logo_url} domain={a.domain} name={a.name || a.domain} fallbackClassName="text-[10px] font-semibold text-foreground/60" />
                                </span>
                                <span className="truncate font-medium">{a.name || a.domain}</span>
                                <span className="ml-auto truncate text-xs text-foreground/60">{a.domain}</span>
                            </CommandItem>
                        ))}
                    </CommandGroup>
                )}
                {pages.length > 0 && (
                    <CommandGroup heading="Go to">
                        {pages.map(({ label, href, icon: Icon }) => (
                            <CommandItem key={href} value={href} onSelect={() => go(href)} className="gap-3 px-2.5 py-2.5">
                                <Icon className="mx-1.5 h-4 w-4 text-foreground/60" />
                                {label}
                            </CommandItem>
                        ))}
                    </CommandGroup>
                )}
                {accounts.length === 0 && (isError || waiting || pages.length === 0) && (
                    <p className="px-3 py-6 text-center text-sm text-foreground/60" role="status">
                        {isError ? "Couldn't search your accounts. Please try again." : waiting ? "Searching…" : `Nothing matches "${text.trim()}"`}
                    </p>
                )}
            </CommandList>
        </Command>
    );
}

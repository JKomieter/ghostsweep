"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Plus, X, Mail, User, Phone, Loader2 } from "lucide-react";

type Selector = {
  id: number;
  selector_type: string;
  selector_value: string;
  last_scanned_at: string | null;
};

function TypeIcon({ type, className }: { type: string; className?: string }) {
  if (type === "email") return <Mail className={className} />;
  if (type === "phone") return <Phone className={className} />;
  return <User className={className} />;
}

export default function SelectorManager({
  selectors,
}: {
  selectors: Selector[];
}) {
  const [value, setValue] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const queryClient = useQueryClient();

  const detectSelectorType = (input: string): "email" | "phone" | "username" => {
    const trimmed = input.trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return "email";
    if (/^\+?[\d\s\-().]{7,}$/.test(trimmed)) return "phone";
    return "username";
  };

  const detectedType = value.trim() ? detectSelectorType(value) : null;
  const hasSpace = detectedType === "username" && /\s/.test(value.trim());

  const addMutation = useMutation({
    mutationFn: async (selectorValue: string) => {
      const res = await fetch("/api/user-selectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selector_value: selectorValue,
          selector_type: detectSelectorType(selectorValue),
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to add selector");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Selector added");
      setValue("");
      setIsAdding(false);
      queryClient.invalidateQueries({ queryKey: ["shadow-data"] });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/user-selectors?id=${id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete");
      return res.json();
    },
    onSuccess: () => {
      toast.success("Selector removed");
      queryClient.invalidateQueries({ queryKey: ["shadow-data"] });
    },
    onError: () => {
      toast.error("Failed to remove selector");
    },
  });

  const handleAdd = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    addMutation.mutate(trimmed);
  };

  return (
    <div className="space-y-4">
      {/* Selector list */}
      {selectors.length === 0 && !isAdding && (
        <p className="text-sm text-foreground/55">
          No selectors added yet. Add an email, phone, or username to begin scanning.
        </p>
      )}
      {selectors.length > 0 && (
        <ul className="-mx-5 divide-y divide-border border-y border-border sm:-mx-6">
          {selectors.map((sel) => (
            <li
              key={sel.id}
              className="group/sel flex items-center justify-between gap-3 px-5 py-2.5 sm:px-6"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <TypeIcon type={sel.selector_type} className="h-3.5 w-3.5 shrink-0 text-foreground/40" />
                <span className="truncate text-sm text-foreground">
                  {sel.selector_value}
                </span>
                <span className="shrink-0 text-xs capitalize text-foreground/45">
                  {sel.selector_type}
                </span>
              </div>
              <button
                onClick={() => deleteMutation.mutate(sel.id)}
                aria-label={`Remove ${sel.selector_value}`}
                className="shrink-0 rounded-md p-1 text-foreground/40 transition-all hover:bg-foreground/[0.05] hover:text-red-600 focus-visible:opacity-100 dark:hover:text-red-400 sm:opacity-0 sm:group-hover/sel:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Add form */}
      {isAdding ? (
        <div className="space-y-2.5">
          <input
            type="text"
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-foreground/35 focus-visible:ring-2 focus-visible:ring-primary"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !hasSpace && handleAdd()}
            placeholder="Email, phone, or username"
            aria-label="Email, phone, or username"
            autoFocus
          />
          {detectedType && (
            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 text-xs text-foreground/55">
                <TypeIcon type={detectedType} className="h-3.5 w-3.5 text-foreground/40" />
                Detected as <span className="font-medium text-foreground/75">{detectedType}</span>
              </p>
              {hasSpace && (
                <p className="text-xs text-red-600 dark:text-red-400">
                  Usernames can&apos;t contain spaces. Add each word as a separate selector.
                </p>
              )}
              {detectedType === "username" && !hasSpace && (
                <p className="text-xs leading-relaxed text-foreground/50">
                  Add usernames you actually use online, not your legal name. No spaces; hyphens, underscores and dots are fine (e.g. <span className="font-medium text-foreground/70">john_doe</span>, <span className="font-medium text-foreground/70">j-doe99</span>). Add each username as a separate selector.
                </p>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={addMutation.isPending || !value.trim() || hasSpace}
              className="flex-1"
            >
              {addMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                "Add"
              )}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setIsAdding(false);
                setValue("");
              }}
              className="text-foreground/60"
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" size="sm" onClick={() => setIsAdding(true)} className="w-full gap-1.5 bg-card">
          <Plus className="h-3.5 w-3.5" />
          Add selector
        </Button>
      )}
    </div>
  );
}

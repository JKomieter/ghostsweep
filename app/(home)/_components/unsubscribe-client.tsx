"use client";

import { useState } from "react";
import { toast } from "sonner";

type Props = {
  initialEmail?: string;
  initialList?: string;
  /** Signed token from an email link. When present, no email address is needed. */
  token?: string;
};

export default function UnsubscribeClient({ initialEmail = "", initialList = "product-updates", token = "" }: Props) {
  const [email, setEmail] = useState(initialEmail);
  const [list] = useState(initialList);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!token && !email) {
      setError("Please enter your email address.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = token
        ? await fetch("/api/unsubscribe/one-click", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token }),
          })
        : await fetch("/api/unsubscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, list }),
          });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to update preferences.");
      }

      setDone(true);
      toast.success("You’ve been unsubscribed.");
    } catch (err) {
      console.error("Unsubscribe error:", err);
      setError("Something went wrong.");
      toast.error("Could not unsubscribe. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-4">
        <h2 className="text-sm font-normal text-emerald-700 dark:text-emerald-300">
          You&apos;re unsubscribed
        </h2>
        <p className="mt-1 text-xs text-emerald-700/80 dark:text-emerald-300/80">
          {email && !token
            ? `${email} won’t get any more GhostSweep tips, alerts, digests or offers.`
            : "You won’t get any more GhostSweep tips, alerts, digests or offers."}
        </p>
        <p className="mt-2 text-xs text-emerald-700/70 dark:text-emerald-300/70">
          If you have an account, we’ll still send what you can’t do without: sign-in, billing and
          security emails, and the results of a scan you start. You can turn any email back on in{" "}
          <a href="/dashboard/settings#email" className="underline">Settings</a>.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-4">
      {!token && (
      <div className="space-y-1.5">
        <label
          htmlFor="email"
          className="block text-xs font-normal text-foreground/60"
        >
          Email address
        </label>
        <input
          id="email"
          type="email"
          value={email}
          placeholder="you@example.com"
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-lg border border-foreground/5 bg-foreground/2 px-3 py-2 text-sm text-foreground placeholder:text-foreground/65 outline-none focus-visible:ring-2 focus-visible:ring-foreground/20"
        />
      </div>
      )}

      {/* If you want multiple lists later, you can expand this */}
      <input type="hidden" value={list} readOnly />

      {error && (
        <p className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full inline-flex items-center justify-center rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60 disabled:cursor-not-allowed transition"
      >
        {isSubmitting ? "Unsubscribing..." : "Unsubscribe from all non-essential emails"}
      </button>
    </form>
  );
}
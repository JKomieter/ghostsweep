/* eslint-disable react/no-unescaped-entities */
"use client";

import { useState, FormEvent } from "react";
import { Mail, ArrowRight, Loader2, ShieldCheck } from "lucide-react";
import DOMPurify from "dompurify";
import { BreachSignupCta } from "./breach-signup-cta";

type Breach = {
  Id?: string | null;
  Name: string | null;
  Title: string | null;
  Domain: string | null;
  BreachDate: string | null;
  PwnCount: number | null;
  IsSensitive: boolean | null;
  Description: string | null;
  DataClasses: string[] | null;
  LogoPath: string | null;
};

type Status = "idle" | "loading" | "success" | "error";

export function QuickExposureCheck() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [breaches, setBreaches] = useState<Breach[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [totalBreaches, setTotalBreaches] = useState(0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    setStatus("loading");
    setError(null);
    setBreaches([]);
    setTotalBreaches(0);

    try {
      const res = await fetch("/api/breach_check", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query }),
      });

      if (!res.ok) {
        let message = "Failed to check breaches";
        try {
          const body = await res.json();
          if (body?.error) message = body.error;
        } catch {
          // ignore JSON parse error
        }
        throw new Error(message);
      }

      const data = await res.json();
      setBreaches((data?.breaches ?? []) as Breach[]);
      setSubmittedQuery(query);
      setTotalBreaches(data?.total ?? data?.breaches?.length ?? 0);
      setStatus("success");
    } catch (err) {
      console.error("Breach check error:", err);
      setError("Something went wrong while checking breaches. Please try again.");
      setStatus("error");
    }
  };

  const hasResults = breaches.length > 0;
  const hiddenCount = Math.max(0, totalBreaches - breaches.length);

  return (
    <section className="space-y-10">
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">
          Optional quick exposure check
        </p>
        <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Check for known breaches
        </h2>
        <p className="mx-auto max-w-xl text-base leading-relaxed text-foreground/60">
          Enter an email or domain to see if it appears in the breach data GhostSweep is monitoring.
        </p>
      </div>

      <div className="mx-auto max-w-2xl space-y-6">
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-border bg-card p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-6"
        >
          <label htmlFor="quick-exposure-query" className="text-sm font-medium text-foreground">
            Email or domain
          </label>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40" aria-hidden />
              <input
                id="quick-exposure-query"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="you@example.com or example.com"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full rounded-md border border-border bg-background py-3 pl-10 pr-4 text-[15px] text-foreground placeholder:text-foreground/40 transition-colors focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
            </div>

            <button
              type="submit"
              disabled={status === "loading" || !query.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:opacity-40"
            >
              {status === "loading" ? (
                <>
                  <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden />
                  Checking…
                </>
              ) : (
                <>
                  Run quick check
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </>
              )}
            </button>
          </div>
        </form>

        <div aria-live="polite" className="space-y-6">
        {status === "error" && error && (
          <div className="rounded-xl border border-red-500/25 bg-card p-5" role="alert">
            <p className="text-[15px] font-medium text-red-700 dark:text-red-400">Something went wrong</p>
            <p className="mt-1 text-sm text-foreground/60">{error}</p>
          </div>
        )}

        {status === "success" && !hasResults && (
          <div className="rounded-xl border border-primary/25 bg-card p-5">
            <div className="flex items-center gap-2 text-[15px] font-medium text-primary">
              <ShieldCheck className="h-4 w-4" aria-hidden />
              No breaches in this dataset
            </div>
            <p className="mt-2 text-sm leading-relaxed text-foreground/60">
              This email or domain doesn't appear in the breach records GhostSweep is currently tracking. It doesn't guarantee complete safety, but it's a positive signal.
            </p>
          </div>
        )}

        {/* Results */}
        {hasResults && (
          <div className="space-y-5">
            <BreachSignupCta query={submittedQuery} breachCount={totalBreaches} />

            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <header className="flex flex-col gap-0.5 border-b border-border px-5 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:px-6">
                <h3 className="text-[15px] font-semibold text-foreground">
                  Breaches found <span className="font-normal tabular-nums text-foreground/45">{breaches.length}</span>
                </h3>
                <p className="text-sm text-foreground/55">
                  Known incidents where this email or domain appeared.
                </p>
              </header>

              <ul className="divide-y divide-border">
                {breaches.map((breach) => {
                  const dateLabel = breach.BreachDate
                    ? new Date(breach.BreachDate).toLocaleDateString()
                    : "Unknown date";

                  const title =
                    breach.Title ||
                    breach.Name ||
                    breach.Domain ||
                    "Unknown breach";

                  const safeHtml = DOMPurify.sanitize(
                    breach.Description ?? "This service was involved in a known data exposure or incident."
                  );

                  const isSensitive = breach.IsSensitive ?? false;
                  const pwnCount = breach.PwnCount;

                  return (
                    <li
                      key={breach.Id ?? `${breach.Name}-${breach.Domain}-${breach.BreachDate}`}
                      className="space-y-2 px-5 py-4 sm:px-6"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-medium text-foreground">
                            {title}
                          </p>
                          <p className="mt-0.5 text-[13px] text-foreground/50">
                            {breach.Domain || "Unknown domain"} · {dateLabel}
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
                            isSensitive
                              ? "bg-red-500/10 text-red-700 ring-red-500/20 dark:text-red-400"
                              : "bg-foreground/[0.04] text-foreground/65 ring-foreground/10"
                          }`}
                        >
                          {isSensitive ? "Sensitive dataset" : "Breach record"}
                        </span>
                      </div>

                      <p
                        className="text-sm leading-relaxed text-foreground/60 [&_a]:text-primary [&_a]:underline"
                        dangerouslySetInnerHTML={{ __html: safeHtml }}
                      />

                      {Array.isArray(breach.DataClasses) && breach.DataClasses.length > 0 && (
                        <p className="text-[13px] text-foreground/50">
                          Data types:{" "}
                          <span className="font-medium text-foreground/75">
                            {breach.DataClasses.join(", ")}
                          </span>
                        </p>
                      )}

                      {typeof pwnCount === "number" && (
                        <p className="text-[13px] text-foreground/50">
                          Approx.{" "}
                          <span className="font-medium tabular-nums text-foreground/80">
                            {pwnCount.toLocaleString()}
                          </span>{" "}
                          accounts included in this incident.
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            <BreachSignupCta
              query={submittedQuery}
              breachCount={totalBreaches}
              hiddenCount={hiddenCount}
            />
          </div>
        )}
        </div>
      </div>
    </section>
  );
}

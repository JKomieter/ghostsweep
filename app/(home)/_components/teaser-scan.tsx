"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Check,
  ExternalLink,
  Search,
  Lock,
  ArrowRight,
  User,
  Mail,
  Loader2,
} from "lucide-react";
import Link from "next/link";
import ServiceLogo from "@/components/service-logo";
import { rememberSignupEmail } from "@/lib/signup-email";
import { trackFunnel } from "@/lib/analytics";
import { saveTeaserHandoff } from "@/lib/teaser-handoff";

// ─── Types ─────────────────────────────────────────────────────
type TeaserProfile = {
  site_name: string;
  profile_url: string;
};

const VISIBLE_COUNT = 15;

// ─── ProgressBar ───────────────────────────────────────────────
function ProgressBar({ progress }: { progress: number }) {
  return (
    <div
      className="w-full h-1 bg-foreground/[0.07] rounded-full overflow-hidden"
      role="progressbar"
      aria-label="Scan progress"
      aria-valuenow={progress}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full bg-primary rounded-full transition-[width] duration-700 ease-out"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
}

// ─── SiteLogo ──────────────────────────────────────────────────
function SiteLogo({ domain, fallback }: { domain: string; fallback: string }) {
  return (
    <ServiceLogo
      domain={domain}
      name={fallback}
      initials={2}
      fallbackClassName="text-xs font-semibold text-foreground/55 uppercase"
    />
  );
}

// ─── Extract domain helper ─────────────────────────────────────
function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace("www.", "");
  } catch {
    return url;
  }
}

// ─── ResultRow (visible) ───────────────────────────────────────
function ResultRow({
  profile,
  index,
}: {
  profile: TeaserProfile;
  index: number;
}) {
  const domain = extractDomain(profile.profile_url);

  return (
    <li
      className="flex items-center gap-4 px-5 py-3.5 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500"
      style={{ animationDelay: `${Math.min(index, 8) * 80}ms`, animationFillMode: "both" }}
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background overflow-hidden">
        <SiteLogo domain={domain} fallback={profile.site_name} />
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-[15px] font-medium text-foreground truncate">
          {profile.site_name}
        </p>
        <p className="text-[13px] text-foreground/50 truncate">{domain}</p>
      </div>

      <a
        href={profile.profile_url}
        target="_blank"
        rel="noopener noreferrer"
        className="hidden shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-foreground/55 transition-colors hover:bg-foreground/[0.04] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
      >
        View
        <ExternalLink className="h-3 w-3" aria-hidden />
        <span className="sr-only">{profile.site_name} profile (opens in a new tab)</span>
      </a>
    </li>
  );
}

// ─── BlurredRow ────────────────────────────────────────────────
function BlurredRow() {
  return (
    <div className="flex items-center gap-4 px-5 py-3.5 select-none" aria-hidden>
      <div className="h-9 w-9 shrink-0 rounded-lg border border-border bg-foreground/[0.04] blur-[2px]" />
      <div className="flex-1 space-y-1.5">
        <div className="h-3.5 w-24 rounded bg-foreground/[0.08] blur-[2px]" />
        <div className="h-2.5 w-36 rounded bg-foreground/[0.05] blur-[2px]" />
      </div>
    </div>
  );
}

// ─── TeaserScan ────────────────────────────────────────────────
export default function TeaserScan({
  defaultUsername = "",
  autoStart = false,
}: {
  defaultUsername?: string;
  autoStart?: boolean;
}) {
  const [username, setUsername] = useState(defaultUsername);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "scanning" | "done" | "error">(
    "idle"
  );
  const [progress, setProgress] = useState(0);
  const [currentMessage, setCurrentMessage] = useState("");
  const [results, setResults] = useState<TeaserProfile[]>([]);
  const [foundCount, setFoundCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");
  const [isRateLimited, setIsRateLimited] = useState(false);
  const [scansRemaining, setScansRemaining] = useState<number | null>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Scroll into view once scanning starts
  useEffect(() => {
    if (status === "scanning" && sectionRef.current) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      sectionRef.current.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "center",
      });
    }
  }, [status]);

  // Record each finished scan once (the stream can report "done" more than one way)
  const trackedDoneRef = useRef(false);
  useEffect(() => {
    if (status !== "done" || trackedDoneRef.current) return;
    trackedDoneRef.current = true;
    trackFunnel({ name: "teaser_scan_completed", props: { profiles_found: foundCount } });
  }, [status, foundCount]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Auto-start when triggered from the Hero inline scan form
  const startScanRef = useRef<((u?: string) => Promise<void>) | null>(null);
  useEffect(() => {
    startScanRef.current = startScan;
  });
  useEffect(() => {
    if (!autoStart || !defaultUsername) return;
    startScanRef.current?.(defaultUsername);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // intentionally runs only on mount

  /** Parse SSE lines from the buffered text and process each JSON payload */
  const processLine = useCallback((line: string) => {
    // SSE lines look like  "data: {json}"  — strip the prefix
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(":")) return; // empty or comment
    const payload = trimmed.startsWith("data: ") ? trimmed.slice(6) : trimmed;
    if (!payload) return;

    let data: Record<string, unknown>;
    try {
      data = JSON.parse(payload);
    } catch {
      return; // malformed
    }

    // Update progress bar & message
    if (typeof data.progress === "number") setProgress(data.progress as number);
    if (data.message) setCurrentMessage(data.message as string);
    if (typeof data.found_count === "number") setFoundCount(data.found_count as number);

    // Append newly discovered profiles
    if (data.new_profiles && Array.isArray(data.new_profiles)) {
      setResults((prev) => {
        const existing = new Set(prev.map((p) => p.profile_url));
        const fresh = (data.new_profiles as TeaserProfile[]).filter(
          (p) => !existing.has(p.profile_url)
        );
        return fresh.length ? [...prev, ...fresh] : prev;
      });
    }

    // Final completed event — full profiles list
    if (data.status === "completed") {
      if (data.profiles && Array.isArray(data.profiles)) {
        setResults(data.profiles as TeaserProfile[]);
        setFoundCount((data.profiles as TeaserProfile[]).length);
      }
      setProgress(100);
      setCurrentMessage("Scan complete.");
      setStatus("done");
    }

    // Failure
    if (data.status === "failed") {
      setErrorMsg((data.message as string) || "Scan failed. Please try again.");
      setStatus("error");
    }
  }, []);

  const connectStream = useCallback(
    async (scanId: string, signal: AbortSignal) => {
      const res = await fetch(`/api/teaser-scan/${scanId}/progress`, {
        headers: { Accept: "text/event-stream" },
        signal,
      });

      if (!res.ok) {
        throw new Error("Failed to connect to scan stream");
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body");

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // SSE events are separated by double newlines
        const parts = buffer.split("\n");
        buffer = parts.pop() || "";

        for (const line of parts) {
          processLine(line);
        }
      }

      // Process any remaining buffer
      if (buffer.trim()) processLine(buffer);

      // If the stream ended and we're still scanning, treat as done
      setStatus((prev) => {
        if (prev === "scanning") {
          setProgress(100);
          setCurrentMessage("Scan complete.");
          return "done";
        }
        return prev;
      });
    },
    [processLine]
  );

  const startScan = useCallback(async (overrideUsername?: string) => {
    const targetUsername = (overrideUsername ?? username).trim();
    if (!targetUsername) return;
    if (overrideUsername !== undefined) setUsername(overrideUsername);

    // Abort any previous stream
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus("scanning");
    trackedDoneRef.current = false;
    trackFunnel({ name: "teaser_scan_started", props: { autostart: overrideUsername !== undefined } });
    setProgress(0);
    setResults([]);
    setFoundCount(0);
    setErrorMsg("");
    setCurrentMessage("Initializing scan…");

    try {
      const res = await fetch("/api/teaser-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: targetUsername,
          email: email.trim() || undefined,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Scan failed" }));
        if (res.status === 429) {
          setIsRateLimited(true);
          throw new Error(err.error || "Daily scan limit reached.");
        }
        throw new Error(err.error || "Scan failed to start");
      }

      const data = await res.json();

      if (!data.scan_id) {
        throw new Error("No scan ID returned");
      }

      // Track remaining scans
      if (typeof data.scans_remaining === "number") {
        setScansRemaining(data.scans_remaining);
      }

      // Step 2: connect to SSE progress stream
      await connectStream(data.scan_id, controller.signal);
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setStatus("error");
      setErrorMsg(
        err instanceof Error ? err.message : "Something went wrong"
      );
    }
  }, [username, email, connectStream]);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus("idle");
    setResults([]);
    setProgress(0);
    setFoundCount(0);
    setIsRateLimited(false);
    setUsername("");
    setEmail("");
    setErrorMsg("");
  }, []);

  const canScan = username.trim().length > 0;
  const hiddenCount = Math.max(0, results.length - VISIBLE_COUNT);
  const loginHref = "/login?mode=signup";

  // Keep what this scan found so the dashboard can pick it up after sign-up
  const onSignupClick = (placement: string) => {
    rememberSignupEmail(email);
    trackFunnel({ name: "teaser_signup_clicked", props: { profiles_found: foundCount, placement } });
    if (username.trim() && foundCount > 0) {
      saveTeaserHandoff({
        username: username.trim(),
        profilesFound: foundCount,
        sites: results.slice(0, 5).map((p) => p.site_name),
      });
    }
  };

  const primaryLink =
    "group inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card";
  const quietButton =
    "inline-flex items-center justify-center rounded-md border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground/70 transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const field =
    "w-full rounded-md border border-border bg-background py-3 pl-10 pr-4 text-[15px] text-foreground placeholder:text-foreground/40 transition-colors focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/15";

  return (
    <div className="w-full" ref={sectionRef}>
      {/* Input form */}
      {status === "idle" && (
        <div className="rounded-xl border border-border bg-card p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-8">
          <div className="mb-6 space-y-1.5">
            <h3 className="text-xl font-semibold tracking-tight text-foreground">
              Try a free shadow scan
            </h3>
            <p className="text-sm text-foreground/60">
              See what&apos;s hiding under your digital identity.
            </p>
          </div>

          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (canScan) startScan();
            }}
          >
            <div className="relative">
              <label htmlFor="teaser-username" className="sr-only">Username</label>
              <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-foreground/40" aria-hidden />
              <input
                id="teaser-username"
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Username (e.g. johndoe_42)"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className={field}
              />
            </div>
            <div className="relative">
              <label htmlFor="teaser-email" className="sr-only">Email (optional)</label>
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-foreground/40" aria-hidden />
              <input
                id="teaser-email"
                type="email"
                autoComplete="email"
                placeholder="Email (optional)"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={field}
              />
            </div>
            <button
              type="submit"
              disabled={!canScan}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-primary py-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Search className="h-4 w-4" aria-hidden />
              Scan my shadow
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-foreground/45">
            {scansRemaining !== null
              ? `${scansRemaining} free scan${scansRemaining !== 1 ? "s" : ""} remaining today`
              : "3 free scans per day · No account required"}
          </p>
        </div>
      )}

      {/* Scanning / Done / Error state */}
      {(status === "scanning" || status === "done" || status === "error") && (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          {/* Header */}
          <div className="flex items-center gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">
                Shadow scan
              </p>
              <p className="mt-0.5 truncate text-[15px] font-semibold text-foreground">
                {username || email}
              </p>
            </div>
            {status === "scanning" && (
              <span className="inline-flex items-center gap-1.5 text-xs text-foreground/55">
                <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden />
                Scanning
              </span>
            )}
          </div>

          {/* Progress area */}
          <div className="space-y-3 border-b border-border px-5 py-4" aria-live="polite">
            <div className="flex items-center justify-between gap-4 text-sm">
              <span className="truncate text-foreground/55">{currentMessage}</span>
              <span className="tabular-nums text-foreground/55">
                {progress}%
              </span>
            </div>
            <ProgressBar progress={progress} />

            {status === "done" && (
              <p className="flex items-center gap-1.5 pt-1 text-sm font-medium text-primary">
                <Check className="h-4 w-4" aria-hidden />
                <span className="tabular-nums">{foundCount}</span> profiles found
              </p>
            )}
          </div>

          {/* Results list */}
          {results.length > 0 && (
            <div>
              {/* Visible results */}
              <ul className="max-h-72 divide-y divide-border overflow-y-auto">
              {results.slice(0, VISIBLE_COUNT).map((profile, i) => (
                <ResultRow key={profile.profile_url} profile={profile} index={i} />
              ))}
              </ul>

              {/* Blurred results */}
              {hiddenCount > 0 && (
                <div className="relative border-t border-border">
                  <div className="divide-y divide-border">
                    {results.slice(VISIBLE_COUNT, VISIBLE_COUNT + 4).map((_, i) => (
                      <BlurredRow key={i} />
                    ))}
                  </div>

                  {/* Upgrade overlay */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-card/85 px-4 text-center">
                    <p className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground/80">
                      <Lock className="h-3.5 w-3.5 text-foreground/45" aria-hidden />
                      {hiddenCount} more profile{hiddenCount !== 1 ? "s" : ""} found. Sign up to see them.
                    </p>
                    <Link
                      href={loginHref}
                      onClick={() => onSignupClick("blur_overlay")}
                      className={primaryLink}
                    >
                      Sign up to reveal all
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Error state */}
          {status === "error" && (
            <div className="space-y-4 px-5 py-8 text-center" role="alert">
              <p className="text-sm text-red-700 dark:text-red-400">{errorMsg}</p>
              {isRateLimited ? (
                <div className="space-y-4">
                  <p className="text-sm text-foreground/60">
                    Create a free account for more scans and full deletion tools.
                  </p>
                  <Link
                    href={loginHref}
                    onClick={() => onSignupClick("rate_limited")}
                    className={primaryLink}
                  >
                    Sign up free
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </Link>
                </div>
              ) : (
                <button type="button" onClick={reset} className={quietButton}>
                  Try again
                </button>
              )}
            </div>
          )}

          {/* Bottom bar — done state CTA */}
          {status === "done" && (
            <div className="border-t border-border px-5 py-5">
              <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
                <p className="text-center text-sm text-foreground/60 sm:text-left">
                  <span className="font-medium tabular-nums text-foreground">
                    {foundCount} profile{foundCount !== 1 ? "s" : ""} found.
                  </span>{" "}
                  Sign up for the full scan and deletion steps.
                </p>
                <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={reset} className={quietButton}>
                    Scan again
                  </button>
                  <Link
                    href={loginHref}
                    onClick={() => onSignupClick("results_footer")}
                    className={primaryLink}
                  >
                    Get full access
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

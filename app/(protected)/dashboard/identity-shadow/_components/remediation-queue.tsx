"use client";

import { Shield, Eye, Lock, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePaywall } from "../../_components/upgrade_paywall";
import { Pill } from "@/components/app/surface";

type BreachEntry = {
  shadow_profile_id: string;
  site_name: string;
  has_breach: boolean;
  profile_url: string;
};

export default function RemediationQueue({
  profiles,
  isPremium,
}: {
  profiles: BreachEntry[];
  isPremium: boolean;
}) {
  const { openPaywall } = usePaywall();
  const breachedProfiles = profiles.filter((p) => p.has_breach);

  const handleReveal = () => {
    if (!isPremium) {
      // Navigate to billing / checkout
      openPaywall("generic");
    }
  };

  return (
    <div className="space-y-5">
      {breachedProfiles.length === 0 ? (
        <div className="flex items-center gap-2.5 text-sm text-foreground/55">
          <Shield className="h-4 w-4 shrink-0 text-primary" />
          No breaches detected
        </div>
      ) : (
        <ul className="-mx-5 max-h-[320px] divide-y divide-border overflow-y-auto border-y border-border sm:-mx-6">
          {breachedProfiles.map((entry, i) => (
            <li key={i} className="space-y-1 px-5 py-3 sm:px-6">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate text-sm font-medium text-foreground">
                  {entry.site_name}
                </span>
                <Pill tone="danger">Leaked</Pill>
              </div>
              <p
                className={`truncate text-xs ${
                  isPremium ? "text-foreground/55" : "select-none text-foreground/55 blur-[3px]"
                }`}
              >
                {entry.profile_url}
              </p>
            </li>
          ))}
        </ul>
      )}

      {/* Reveal Toggle / Upgrade CTA */}
      {!isPremium && breachedProfiles.length > 0 && (
        <div className="space-y-3">
          <div className="space-y-1">
            <p className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Lock className="h-3.5 w-3.5 text-foreground/50" />
              Reveal full data
            </p>
            <p className="text-sm leading-relaxed text-foreground/55">
              Upgrade to see full profile URLs, leaked credentials, and unlock
              automated account deletion.
            </p>
          </div>
          <Button onClick={handleReveal} className="w-full gap-1.5">
            Upgrade to Pro
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {/* Cleartext indicator for premium users */}
      {isPremium && breachedProfiles.length > 0 && (
        <div className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-2 text-foreground/60">
            <Eye className="h-4 w-4 text-foreground/45" />
            Showing full URLs
          </span>
          <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />
        </div>
      )}
    </div>
  );
}

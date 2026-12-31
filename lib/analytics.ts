"use client";

// Full funnel tracking, from the homepage teaser to purchase:
//   (homepage_cta_clicked / hero_breach_check_completed) → teaser_scan_started →teaser_scan_completed → teaser_signup_clicked
//   → signup_submitted / google_auth_started → connect_prompt_clicked → connect_page_opened → connect_continued (or connect_skipped)
//   → inbox_first_connected → sweep_started → sweep_completed
//   → paywall_opened → checkout_started → purchase_completed (or checkout_canceled).
// Events go to Vercel Analytics (funnel/drop-off) and the matching Meta / Reddit Pixel standard event (ad optimisation).
// Props carry counts and labels only, never emails, usernames or other personal data.
import { track } from "@vercel/analytics";
import { event as metaEvent } from "@/lib/meta-pixels";
import { trackRedditPurchase, trackRedditSignUp } from "@/lib/reddit-pixel";
import { PAID_PLANS, type PaidPlanId } from "@/lib/plans";

type Props = Record<string, string | number | boolean | null>;

export type FunnelEvent =
    | { name: "homepage_cta_clicked"; props: { placement: string } }
    | { name: "hero_breach_check_completed"; props: { breaches_found: number } }
    | { name: "teaser_scan_started"; props: { autostart: boolean } }
    | { name: "teaser_scan_completed"; props: { profiles_found: number } }
    | { name: "teaser_signup_clicked"; props: { profiles_found: number; placement: string } }
    | { name: "signup_submitted"; props: { method: "email" } }
    | { name: "google_auth_started"; props: { intent: "signin" | "signup" } }
    // Where people stop before connecting. `after` is why they're back on the page: "denied", "missing" or "no_inbox" (lib/connect-inbox)
    | { name: "connect_prompt_clicked"; props: { provider: "gmail" | "outlook"; placement: string } }
    | { name: "connect_page_opened"; props: { provider: "gmail" | "outlook"; after: "none" | "denied" | "missing" | "no_inbox"; first_inbox: boolean } }
    | { name: "connect_continued"; props: { provider: "gmail" | "outlook"; first_inbox: boolean } }
    | { name: "connect_skipped"; props: { provider: "gmail" | "outlook"; first_inbox: boolean } }
    // Which inbox people without Gmail or Outlook would like us to support
    | { name: "inbox_support_wanted"; props: { inbox: "yahoo" | "icloud" | "other" } }
    // The user's first inbox ever (set by the OAuth callbacks): our "real signup" for ad optimisation
    | { name: "inbox_first_connected"; props: { provider: "gmail" | "outlook" } }
    | { name: "sweep_started"; props: { provider: string } }
    | { name: "sweep_completed"; props: { accounts_found: number; breaches_found: number } }
    // Coming back (lib/whats-new). How long they were away stays a rough label; the date never leaves their browser
    | { name: "dashboard_returned"; props: { away: string; paid: boolean; has_news: boolean } }
    | { name: "return_item_clicked"; props: { item: "request" | "expiring" | "accounts" | "breaches" | "money" | "scan" } }
    | { name: "scan_reminder_added"; props: { calendar: "google" | "file" } }
    | { name: "paywall_opened"; props: { reason: string } }
    | { name: "checkout_started"; props: { plan: PaidPlanId; source: string } }
    | { name: "checkout_canceled"; props: { plan: string } }
    | { name: "purchase_completed"; props: { plan: PaidPlanId; value: number; currency: string; session_id: string } };

/** Numeric price of a plan, e.g. 12.99 — used for Meta's InitiateCheckout value. */
function planValue(plan: PaidPlanId) {
    return Number(PAID_PLANS[plan].price.replace(/[^0-9.]/g, ""));
}

export function trackFunnel(e: FunnelEvent) {
    try {
        track(e.name, e.props as Props);
    } catch {
        // Analytics must never break the product
    }

    if (e.name === "signup_submitted") {
        metaEvent("CompleteRegistration", { content_name: "email_signup" });
    } else if (e.name === "inbox_first_connected") {
        trackRedditSignUp();
    } else if (e.name === "checkout_started") {
        metaEvent("InitiateCheckout", {
            value: planValue(e.props.plan),
            currency: "USD",
            content_name: PAID_PLANS[e.props.plan].name,
        });
    } else if (e.name === "purchase_completed") {
        metaEvent(
            "Purchase",
            {
                value: e.props.value,
                currency: e.props.currency,
                content_name: PAID_PLANS[e.props.plan].name,
                content_type: PAID_PLANS[e.props.plan].mode === "payment" ? "product" : "subscription",
            },
            // Stripe session ID as the event ID lets Meta dedupe it against a future server-side (CAPI) event
            { eventID: e.props.session_id }
        );
        trackRedditPurchase({
            value: e.props.value,
            currency: e.props.currency,
            conversionId: e.props.session_id,
        });
    }
}

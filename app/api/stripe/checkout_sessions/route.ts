import { safeError } from "@/utils/safe-error";
import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { createClient } from '@/utils/supabase/server';
import stripe from '@/lib/stripe';
import { resolvePlan } from '@/lib/entitlements';
import { BUSTER_REFUND_NOTE, NO_REFUND_NOTE } from '@/lib/plans';
import { createAdminClient } from '@/utils/supabase/admin';
import { REFERRAL_COUPON, busterCreditCents, busterCreditCoupon, referralApplies } from '@/lib/checkout-discounts';
import { closeOlderCheckouts, subscriptionBlock } from '@/lib/checkout-guard';
import type Stripe from 'stripe';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

const redis = Redis.fromEnv();

/** Create a coupon the first time it's needed; returns its ID. */
async function ensureCoupon(coupon: Stripe.CouponCreateParams & { id: string }): Promise<string> {
    try {
        await stripe.coupons.retrieve(coupon.id);
    } catch (err) {
        if ((err as { code?: string })?.code !== "resource_missing") throw err;
        try {
            await stripe.coupons.create(coupon);
        } catch (createErr) {
            // Two checkouts created it at once: fine, it exists now
            if ((createErr as { code?: string })?.code !== "resource_already_exists") throw createErr;
        }
    }
    return coupon.id;
}
const checkoutRateLimit = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(5, '60 s'),
    analytics: true,
    prefix: 'ratelimit:checkout',
});

export async function POST(req: NextRequest) {
    try {
        const headersList = await headers()
        const origin = headersList.get('origin')

        const supabase = await createClient();

        // Check authentication
        const {
            data: { user },
            error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
            return NextResponse.json(
                { error: "Unauthorized. Please log in." },
                { status: 401 }
            );
        }

        // Rate limiting for premium checkout
        const ip = headersList.get("x-forwarded-for") || "127.0.0.1";
        const { success, reset } = await checkoutRateLimit.limit(user.id || ip);
        
        if (!success) {
            const retryAfter = Math.ceil((reset - Date.now()) / 1000);
            return NextResponse.json(
                { 
                    error: "High Demand",
                    message: "GhostSweep is currently experiencing high demand for our premium features. To ensure the highest level of service for all members, please take a brief pause and try again in a few moments.",
                    retryAfter
                },
                { 
                    status: 429,
                    headers: {
                        'Retry-After': retryAfter.toString(),
                    }
                }
            );
        }

        // Plans map to Stripe prices server-side; the checkout mode is derived from the plan
        // rather than trusted from the client (a recurring price can't be bought in payment mode).
        const PLAN_PRICES: Record<string, { price: string | undefined; mode: "subscription" | "payment" }> = {
            buster: { price: process.env.STRIPE_PRICE_BUSTER, mode: "payment" },
            pro: { price: process.env.STRIPE_PRICE_PRO, mode: "subscription" },
            sentinel: { price: process.env.STRIPE_PRICE_SENTINEL, mode: "subscription" },
        };

        // Accept either { plan } or a legacy { price_id }
        const contentType = req.headers.get("content-type") || "";
        let plan: string | undefined;
        let requested_price_id: string | undefined;
        let referral_code: string | undefined;

        if (contentType.includes("application/json")) {
            const body = await req.json();
            plan = body.plan;
            requested_price_id = body.price_id;
            referral_code = body.referral_code;
        } else {
            const formData = await req.formData();
            plan = (formData.get("plan") as string | null) ?? undefined;
            requested_price_id = (formData.get("price_id") as string | null) ?? undefined;
            referral_code = (formData.get("referral_code") as string | null) ?? undefined;
        }

        const planKey = plan && PLAN_PRICES[plan]
            ? plan
            : Object.keys(PLAN_PRICES).find((k) => PLAN_PRICES[k].price && PLAN_PRICES[k].price === requested_price_id);
        const planConfig = planKey ? PLAN_PRICES[planKey] : undefined;

        if (!planKey || !planConfig?.price) {
            return NextResponse.json(
                { error: "Invalid pricing plan." },
                { status: 400 }
            );
        }

        const price_id = planConfig.price;
        const price_mode = planConfig.mode;

        // Check existing subscription
        const { data: subRow } = await supabase
            .from("user_subscriptions")
            .select("stripe_customer_id, current_plan, renews_at, last_payment_at")
            .eq("user_id", user.id)
            .maybeSingle();

        const activePlan = resolvePlan(subRow);

        // If already on an active subscription, don't allow checkout (a lapsed one can re-subscribe)
        if (activePlan === 'pro' || activePlan === 'sentinel') {
            return NextResponse.json(
                { error: "You already have an active subscription." },
                { status: 400 }
            );
        }

        // Buster users can upgrade to pro/sentinel — only block re-buying buster
        if (activePlan === 'buster' && price_mode === 'payment') {
            return NextResponse.json(
                { error: "You already own The Buster. Upgrade to Pro for unlimited access." },
                { status: 400 }
            );
        }

        let stripeCustomerId = subRow?.stripe_customer_id as string | null;

        // Verify the stored customer exists in the current Stripe mode
        // (live-mode IDs fail with test keys and vice versa)
        if (stripeCustomerId) {
            try {
                const existing = await stripe.customers.retrieve(stripeCustomerId);
                if ((existing as { deleted?: boolean }).deleted) {
                    stripeCustomerId = null;
                }
            } catch (err: unknown) {
                if ((err as { code?: string })?.code === 'resource_missing') {
                    console.warn(`Stripe customer ${stripeCustomerId} not found in current mode — creating new.`);
                    stripeCustomerId = null;
                } else {
                    throw err;
                }
            }
        }

        // Our row can be behind Stripe (the webhook comes after the payment), so ask Stripe too
        if (stripeCustomerId) {
            const blocked = await subscriptionBlock(stripe, stripeCustomerId);
            if (blocked) return NextResponse.json({ error: blocked }, { status: 400 });
        }

        // Create Stripe customer if needed
        if (!stripeCustomerId) {
            const customer = await stripe.customers.create({
                email: user.email,
                metadata: { supabase_user_id: user.id },
            }, {
                // Two tabs at once get the same customer, not one each
                idempotencyKey: `customer-${user.id}-${Math.floor(Date.now() / 600_000)}`,
            });
            stripeCustomerId = customer.id;

            const { error: funcError } = await supabase.functions.invoke("update-user-stripeId", {
                body: { userId: user.id, stripeCustomerId },
                headers: { "x-ghostsweep-secret": process.env.FUNCTION_SECRET! }
            });
            if (funcError) console.error("Failed to store Stripe customer ID:", funcError);
        }

        // Referral: the friend gets 50% off their first payment, whatever plan the referrer is on.
        // The referrer's row belongs to another user, so it's read with the admin client: the user's
        // own client can only see their own user_subscriptions row (RLS), which hid every referrer.
        let referrerStripeCustomerId: string | null = null;
        let referrerSupabaseId: string | null = null;
        if (referral_code) {
            const { data: referrerSub } = await createAdminClient()
                .from("user_subscriptions")
                .select("stripe_customer_id, user_id")
                .eq("referral_code", referral_code)
                .maybeSingle();

            if (!referrerSub) {
                console.warn("Unknown referral code at checkout");
            } else if (referralApplies({ referrerUserId: referrerSub.user_id, userId: user.id, lastPaymentAt: subRow?.last_payment_at })) {
                referrerStripeCustomerId = referrerSub.stripe_customer_id ?? null;
                referrerSupabaseId = referrerSub.user_id;
            }
        }

        // One discount per session (Stripe allows a single coupon here)
        let couponId: string | null = null;
        if (referrerSupabaseId) {
            couponId = await ensureCoupon(REFERRAL_COUPON);
        } else if (activePlan === "buster" && price_mode === "subscription") {
            // A Buster Pass bought in the last BUSTER_CREDIT_DAYS comes off the first Pro or Annual payment
            const sessions = await stripe.checkout.sessions.list({ customer: stripeCustomerId, limit: 20 });
            const cents = busterCreditCents(sessions.data);
            if (cents > 0) couponId = await ensureCoupon(busterCreditCoupon(cents));
        }
        // Create Checkout Session
        const session = await stripe.checkout.sessions.create({
            customer: stripeCustomerId,
            line_items: [{ price: price_id, quantity: 1 }],
            mode: price_mode,
            success_url: `${origin}/dashboard/billing/success?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${origin}/dashboard/billing?canceled=true&plan=${planKey}`,
            automatic_tax: { enabled: true },
            // Always allow Stripe to save the billing address the customer enters,
            // which is required for automatic tax when no address is on the customer yet
            customer_update: { address: 'auto' },
            billing_address_collection: 'auto',
            // Refund terms on the payment page, before payment: no plan is refundable once results are unlocked
            custom_text: { submit: { message: planKey === "buster" ? BUSTER_REFUND_NOTE : NO_REFUND_NOTE } },
            // Stripe rejects allow_promotion_codes and discounts together
            ...(couponId
                ? { discounts: [{ coupon: couponId }] }
                : { allow_promotion_codes: true }),
            metadata: {
                supabase_user_id: user.id,
                price_id,
                plan: planKey,
                ...(referral_code ? { referral_code } : {}),
                ...(referrerStripeCustomerId ? { referrer_stripe_customer_id: referrerStripeCustomerId } : {}),
                ...(referrerSupabaseId ? { referrer_supabase_id: referrerSupabaseId } : {}),
            },
        });

        if (!session.url) {
            throw new Error("Failed to create checkout session URL");
        }

        // Only this checkout can be paid now. If an older one couldn't be closed, it may have just been paid.
        if (!(await closeOlderCheckouts(stripe, stripeCustomerId, session))) {
            const blocked = await subscriptionBlock(stripe, stripeCustomerId);
            if (blocked) {
                await stripe.checkout.sessions.expire(session.id);
                return NextResponse.json({ error: blocked }, { status: 400 });
            }
        }

        // Remember the checkout, so one reminder goes out if it isn't paid (backend lifecycle job).
        // Users can't write their own subscription row, hence the admin client. Never blocks checkout.
        const { error: startedError } = await createAdminClient()
            .from("user_subscriptions")
            .update({ checkout_started_at: new Date().toISOString(), checkout_started_plan: planKey })
            .eq("user_id", user.id);
        if (startedError) console.error("Couldn't record checkout start:", safeError(startedError));

        // Return URL for client-side redirect
        return NextResponse.json({
            url: session.url,
            sessionId: session.id,
        });

    } catch (err) {
        console.error("Stripe checkout error:", safeError(err));

        // Handle specific Stripe errors
        if (err instanceof Error && err.message.includes('No such price')) {
            return NextResponse.json(
                { error: "Invalid pricing plan. Please contact support." },
                { status: 400 }
            );
        }

        return NextResponse.json(
            { error: "Failed to create checkout session. Please try again." },
            { status: 500 }
        );
    }
}
// Whether the user's last renewal payment failed, asked from Stripe so it clears as soon as it's paid.
import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { safeError } from "@/utils/safe-error";
import stripe from "@/lib/stripe";
import { paymentProblem, type PaymentProblem } from "@/lib/payment-problem";

export async function GET() {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data: row, error } = await supabase
        .from("user_subscriptions")
        .select("stripe_customer_id")
        .eq("user_id", user.id)
        .maybeSingle();
    if (error) {
        console.error("payment_status: couldn't load the subscription", error);
        return NextResponse.json({ error: "Couldn't check your payment" }, { status: 500 });
    }
    if (!row?.stripe_customer_id) return NextResponse.json<{ problem: PaymentProblem | null }>({ problem: null });

    try {
        // Without a status filter Stripe returns every subscription that hasn't been cancelled
        const subs = await stripe.subscriptions.list({
            customer: row.stripe_customer_id,
            limit: 10,
            expand: ["data.latest_invoice"],
        });
        return NextResponse.json<{ problem: PaymentProblem | null }>({ problem: paymentProblem(subs.data) });
    } catch (e) {
        // A customer from the other Stripe mode (test or live) has no payments here
        if ((e as { code?: string })?.code === "resource_missing") return NextResponse.json({ problem: null });
        console.error("payment_status: Stripe lookup failed", safeError(e));
        return NextResponse.json({ error: "Couldn't check your payment" }, { status: 502 });
    }
}

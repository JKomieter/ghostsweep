import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";
import stripe from "@/lib/stripe";
import { revokeGoogleTokens } from "@/utils/google_revoke";
import { hasRecentAuthentication, reauthRequiredResponse } from "@/utils/recent-auth";
import { createAdminClient } from "@/utils/supabase/admin";
import { deleteReasonText } from "@/lib/delete-reasons";
import { anonymiseReports } from "@/lib/anonymise-reports";

export async function POST(request: Request) {
    const supabase = await createClient();
    const {
        data: { user },
        error: userError,
    } = await supabase.auth.getUser();

    if (userError) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!user?.id) {
        return NextResponse.json({ error: "User ID not found" }, { status: 400 });
    }

    // Irreversible: require the user to have signed in recently, not just hold an old session
    if (!(await hasRecentAuthentication(supabase))) {
        return reauthRequiredResponse();
    }

    const body = await request.json().catch(() => null);
    // Optional: nobody has to explain themselves to leave
    const reason = deleteReasonText(body?.reason, body?.details);

    console.log("Deleting user ID:", user.id);

    // Cancel Stripe subscription if exists
    try {
        // Get user's subscription from your database
        const { data: subscription } = await supabase
            .from("user_subscriptions") // or whatever your table is called
            .select("stripe_customer_id")
            .eq("user_id", user.id)
            .single();

        // Optional: Delete customer from Stripe entirely
        if (subscription?.stripe_customer_id) {
            await stripe.customers.del(subscription.stripe_customer_id);
            console.log("Deleted Stripe customer:", subscription.stripe_customer_id);
        }
    } catch (stripeError) {
        console.error("Error cancelling Stripe subscription:", stripeError);
        // Don't fail user deletion if Stripe fails
        // Just log it and continue
    }

    // Revoke every connected Gmail grant at Google before the stored tokens are deleted
    const { data: gmailAccounts, error: gmailError } = await supabase
        .from("gmail_accounts")
        .select("refresh_token_encrypted, access_token_encrypted")
        .eq("user_id", user.id);

    if (gmailError) {
        console.error("Error loading Gmail accounts for revocation:", gmailError.message);
    }

    await Promise.all((gmailAccounts ?? []).map((account) => revokeGoogleTokens(account)));

    // Keep what they reported, without who they are
    await anonymiseReports(createAdminClient(), user);

    // Delete user from Supabase
    const { error } =await supabase.functions.invoke("delete-user", {
        body: { userId: user.id },
        headers: {
            "x-ghostsweep-secret": process.env.FUNCTION_SECRET!
        }
    });

    if (error) {
        console.error("Error deleting user:", error);
        return NextResponse.json(
            { error: "Internal Server Error" },
            { status: 500 }
        );
    }

    // Record why they left, and nothing that says who they were.
    // The account is already gone, so a failure here is only logged.
    const { error: reasonError } = await createAdminClient()
        .from("deleted_users")
        .insert({ reason });
    if (reasonError) {
        console.error("Error saving delete reason:", reasonError.message);
    }

    return NextResponse.json({ message: "Account and subscription deleted successfully" });
}

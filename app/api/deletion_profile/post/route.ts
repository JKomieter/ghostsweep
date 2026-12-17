import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { COUNTRIES, US_STATES } from "@/lib/deletion-request-template";

// The user's country (and US state) picks the law a deletion request cites. The name only signs it,
// so it's optional: a request needs nothing but the address on the account.
export async function POST(req: NextRequest) {
    try {
        const supabase = await createClient();

        const {
            data: { user },
            error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = await req.json();
        const { full_name, country, region } = body ?? {};

        if (full_name != null && (typeof full_name !== "string" || full_name.length > 200)) {
            return NextResponse.json({ error: "full_name must be a string up to 200 characters" }, { status: 400 });
        }
        if (!country || typeof country !== "string" || !COUNTRIES.includes(country)) {
            return NextResponse.json({ error: "Pick a country from the list" }, { status: 400 });
        }
        if (region != null && (typeof region !== "string" || !US_STATES.includes(region))) {
            return NextResponse.json({ error: "Pick a state from the list" }, { status: 400 });
        }

        const { error } = await supabase.from("deletion_profiles").upsert(
            {
                full_name: typeof full_name === "string" ? full_name.trim() || null : null,
                country,
                // A state only means something in the US
                region: country === "United States" ? region ?? null : null,
                user_id: user.id,
            },
            { onConflict: "user_id" },
        );
        if (error) {
            console.error("Error saving deletion profile:", error);
            return NextResponse.json({ error: "Couldn't save your details" }, { status: 500 });
        }

        return NextResponse.json({ success: "Deletion Profile created" }, { status: 200 });
    } catch (error) {
        console.error("Error creating deletion template:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}

// Support reports and feedback outlive the account: they say what to fix. When someone deletes their
// account we keep the message and remove who sent it: the user ID, the email, and that same address
// wherever they typed it in the message.
import type { SupabaseClient } from "@supabase/supabase-js";

export function withoutAddress(text: string | null, email: string | null | undefined): string | null {
    if (!text || !email) return text;
    const literal = email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return text.replace(new RegExp(literal, "gi"), "[email removed]");
}

/**
 * Run with the admin client just before the account is deleted: deleting the user deletes any report
 * still tied to them. Never throws, because a problem here must not stop someone from leaving.
 */
export async function anonymiseReports(admin: SupabaseClient, user: { id: string; email?: string | null }): Promise<void> {
    try {
        const { data, error } = await admin.from("reports").select("id, summary").eq("user_id", user.id);
        if (error) throw error;
        for (const report of data ?? []) {
            const { error: updateError } = await admin
                .from("reports")
                .update({ user_id: null, email: null, summary: withoutAddress(report.summary, user.email) })
                .eq("id", report.id);
            if (updateError) throw updateError;
        }
    } catch (err) {
        console.error("Error anonymising reports:", (err as { message?: string })?.message ?? err);
    }
}

// Saves a user's correction on a found item ("Not recoverable", "Already used", "Correct",
// "Not a subscription", or undo) and logs it to value_feedback so the rules can be tuned.
// Only the label, the rule that matched, the type and who sent it are kept: never the email's
// subject, text, code or link.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ValueUserLabel } from "@/lib/found-values";

export const VALUE_LABELS: ValueUserLabel[] = ["not_recoverable", "already_used", "correct"];

export async function saveValueLabels(
    supabase: SupabaseClient,
    userId: string,
    ids: string[],
    label: ValueUserLabel | null,
    onlyType?: string,
): Promise<{ updated: number; error?: string }> {
    let query = supabase
        .from("found_values")
        .update({ user_label: label, user_label_at: label ? new Date().toISOString() : null })
        .eq("user_id", userId)
        .in("id", ids);
    if (onlyType) query = query.eq("type", onlyType);
    const { data: rows, error } = await query.select("id, type, service_name, email_from, match_rule, confidence, rules_version");
    if (error) return { updated: 0, error: error.message };

    const feedback = (rows ?? []).map((r) => ({
        user_id: userId,
        found_value_id: r.id,
        label: label ?? "undo",
        value_type: r.type,
        service_name: r.service_name,
        sender_domain: /@([^>\s]+)/.exec(r.email_from ?? "")?.[1]?.toLowerCase() ?? null,
        match_rule: r.match_rule,
        confidence: r.confidence,
        rules_version: r.rules_version,
    }));
    if (feedback.length) {
        const { error: fbError } = await supabase.from("value_feedback").insert(feedback);
        if (fbError) console.error("Error saving value feedback:", fbError); // the label itself is saved
    }
    return { updated: rows?.length ?? 0 };
}

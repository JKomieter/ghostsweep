"use client";

import { useEffect } from "react";
import { toast } from "sonner";

// Back from allowing GhostSweep to send deletion requests from Outlook (/api/microsoft/oauth?purpose=send)
// or Gmail (/api/google/oauth/start?purpose=send): the callback returns to the page the user started on
// with ?outlook_send=<result> or ?gmail_send=<result>. Mounted in the dashboard layout so it works on
// every page that can send.
export default function OutlookSendResult() {
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const key = params.has("gmail_send") ? "gmail_send" : "outlook_send";
        const result = params.get(key);
        if (!result) return;
        const provider = key === "gmail_send" ? "Gmail" : "Outlook";

        if (result === "allowed") {
            toast.success(`GhostSweep can send from ${provider} now`, { description: "Send your deletion request again." });
        } else if (result === "denied") {
            toast.error(`Sending from ${provider} wasn't allowed`, {
                description: `We can't send deletion requests from ${provider} without it. The account page has other ways to delete each account.`,
                duration: 8000,
            });
        } else if (result === "other_account") {
            toast.error(`That was a different ${provider} account`, {
                description: "Sign in with the address the account was found in, then allow sending.",
                duration: 8000,
            });
        }

        // Keep the rest of the page's query string, so a refresh doesn't show it again
        params.delete(key);
        const rest = params.toString();
        window.history.replaceState({}, document.title, window.location.pathname + (rest ? `?${rest}` : ""));
    }, []);

    return null;
}

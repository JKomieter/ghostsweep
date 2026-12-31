// Copy for /inbox-access. Every line describes what the scanner (ghostsweep-api) really does, so a change there
// that reads, sends or keeps something new has to be added here. The FAQ and its structured data share FAQS.

export const STEPS = [
    {
        title: "You allow access on Google's or Microsoft's own page",
        text: "You sign in with them, not with us, so we never see your email password. The permission covers your whole mailbox. It lets us read email, but not change, move or delete it.",
    },
    {
        title: "We look for signs of accounts",
        text: "We check senders, subject lines and short previews for things like sign-ups, receipts and security alerts. We open the full email only when we need more detail, such as a gift card code or an unsubscribe link.",
    },
    {
        title: "AI helps with the unclear ones",
        text: "We send some emails to Google's Gemini AI to work out what they are. That can mean the sender, the subject and part of the text, and sometimes an attached image or PDF, such as a receipt.",
    },
    {
        title: "You see what we found",
        text: "Your accounts, breaches, newsletters, subscriptions and gift cards appear in your dashboard. Nothing is deleted, cancelled or sent unless you choose it.",
    },
];

export const KEPT = [
    { what: "Accounts", detail: "The company's name and website, when it first and last emailed you, and how many emails it sent." },
    { what: "Newsletters", detail: "The sender and its unsubscribe link." },
    {
        what: "Subscriptions, gift cards and refunds",
        detail: "The sender, subject, date and short preview of the email, plus details such as the price, code or PIN.",
    },
    { what: "Breaches", detail: "Which known data breaches your email address appears in." },
    { what: "AI answers", detail: "What the AI worked out about an email, for just over a year, so your next scan is faster." },
    { what: "Your connection", detail: "The key Google or Microsoft gives us, encrypted, until you disconnect." },
];

export const NOT_KEPT = [
    "Full emails or attachments",
    "Your email password",
    "A copy of your mailbox",
];

export const LATER = [
    { when: "Free plan", text: "Only when you start a scan." },
    {
        when: "Paid plans",
        text: "We also check for new sign-ups a few times a day, so we can tell you about new accounts. Pro adds an automatic scan about once a week.",
    },
    { when: "After you send a deletion request", text: "We look for the company's reply, so we can show you it answered." },
];

export const LEAVE = [
    {
        title: "Disconnect your inbox",
        text: "Settings → Disconnect. We delete our key, so we can't read your email anymore. What we already found stays until you delete it.",
    },
    {
        title: "Delete what we found",
        text: "Settings → Delete all scanned data. It lists exactly what goes and what stays before you confirm.",
    },
    {
        title: "Delete your GhostSweep account",
        text: "Also in Settings. This removes your profile, your connected inboxes and your results.",
    },
];

export const FAQS = [
    {
        q: "Can GhostSweep delete or change my emails?",
        a: "No. The permission you give when you connect only lets us read. Google and Microsoft block anything else.",
    },
    {
        q: "Can GhostSweep send email from my address?",
        a: "Not when you connect. We ask for that separately, the first time you choose to send a deletion request, and we use it only for requests and follow-ups you approve.",
    },
    {
        q: "Will you see my personal emails?",
        a: "The permission covers them, so a scan can come across them. We look for emails from companies and don't save personal conversations as accounts. The work is done by software. Our team doesn't read your inbox, except where it's needed to fix a problem or for security.",
    },
    {
        // Paid Services terms: https://ai.google.dev/gemini-api/terms (checked 31 Dec 2026). Only true while billing is on.
        q: "Does Google use my emails to improve its AI?",
        a: "Google's terms say no. We use the paid version of Gemini, where Google doesn't use what we send, or the answers, to improve its products. It does keep a log for a limited time to check for misuse.",
    },
    {
        q: "Do you look in Spam and Trash?",
        a: "Sometimes. In Gmail, the search for gift cards and subscriptions includes Spam and Trash, because real ones can end up there.",
    },
    {
        q: "Do you sell my data?",
        a: "No. We don't sell it or use your email for ads.",
    },
    {
        q: "How do I check that access is gone?",
        a: "For Gmail, disconnecting in GhostSweep also removes our access at Google. For Outlook, we delete our key, and you can remove GhostSweep from your Microsoft account's app permissions too.",
    },
];

export const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
};

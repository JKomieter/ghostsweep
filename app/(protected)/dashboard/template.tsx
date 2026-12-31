/** Next.js makes a new template for each page, so every page fades in instead of snapping into place. */
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
    return <div className="animate-page-in">{children}</div>;
}

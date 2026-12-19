"use client"
import Breaches from "./_components/breaches_table";
import DashboardPageTitle from "./_components/dashboard_page_title";
import FreemiumUpgradeTeaser from "./_components/freemium_upgrade_teaser";
import News from "./_components/news";
import SummaryCards from "./_components/summary-cards";
import NextStepPlan from "./_components/next_step_plan";
import ShareResultsCard from "./_components/share_results_card";
import ReferralShareCta from "./_components/referral_share_cta";
import TeaserHandoffBanner from "./_components/teaser_handoff_banner";

// The plan comes before any offer: show people what to do next, then (one at a time) what an
// upgrade adds. The plan and the teaser decide between them which offer shows (lib/next-steps).
export default function DashboardPage() {
    return (
        <div className="p-4 md:p-8 min-h-[calc(100vh-3.5rem)]">
            <div className="max-w-6xl mx-auto space-y-8">
                <DashboardPageTitle />
                <TeaserHandoffBanner />
                <SummaryCards />
                <NextStepPlan />
                <FreemiumUpgradeTeaser />
                <ShareResultsCard />
                <ReferralShareCta />
                <div className="grid sm:grid-cols-3 gap-6 grid-cols-1">
                    <Breaches />
                    <News />
                </div>
            </div>
        </div>
    )
}

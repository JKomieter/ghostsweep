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
import SignupExposureCard from "./_components/signup_exposure_card";
import ExampleScanResult from "./_components/example_scan_result";
import ReadyRequests from "./_components/deletion_requests/ready_requests";
import WhatsNew from "./_components/whats_new";
import NextScan from "./_components/next_scan";
import OverviewReveal from "./_components/overview_reveal";
import { PageShell } from "@/components/app/surface";

// Someone coming back sees what changed first. Then the plan, before the totals and any offer: show people what to do next, then (one at a time) what an
// upgrade adds. The plan and the teaser decide between them which offer shows (lib/next-steps).
export default function DashboardPage() {
    return (
        <PageShell>
            <DashboardPageTitle />
            <TeaserHandoffBanner />
            <OverviewReveal>
                <SignupExposureCard />
                <ExampleScanResult />
                <WhatsNew />
                <ReadyRequests />
                <NextStepPlan />
                <NextScan />
                <SummaryCards />
                <FreemiumUpgradeTeaser />
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                    <div className="min-w-0 lg:col-span-2">
                        <Breaches />
                    </div>
                    <News />
                </div>
                <ShareResultsCard />
                <ReferralShareCta />
            </OverviewReveal>
        </PageShell>
    )
}

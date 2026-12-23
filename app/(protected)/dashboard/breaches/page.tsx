import { PageHeader, PageShell } from "@/components/app/surface";
import Breaches from "../_components/breaches_table";

// Breach Alerts Page: the same breach list as the Overview, on its own page
export default function BreachesPage() {
  return (
    <PageShell>
      <PageHeader
        title="Breaches"
        description="Public data breaches that include your accounts, what was exposed, and what to do about each one."
      />
      <Breaches />
    </PageShell>
  );
}

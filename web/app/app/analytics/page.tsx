import { AppShell } from "@/components/AppShell";
import { AnalyticsView } from "@/components/analytics/AnalyticsView";

export default function AnalyticsPage() {
  return (
    <AppShell activePath="/app/analytics">
      <AnalyticsView />
    </AppShell>
  );
}

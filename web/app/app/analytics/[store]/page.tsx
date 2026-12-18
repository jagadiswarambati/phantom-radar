import { use } from "react";
import { AppShell } from "@/components/AppShell";
import { AnalyticsView } from "@/components/analytics/AnalyticsView";

export default function StoreAnalyticsPage({
  params,
}: {
  params: Promise<{ store: string }>;
}) {
  const { store } = use(params);
  return (
    <AppShell activePath="/app/analytics">
      <AnalyticsView initialStoreId={decodeURIComponent(store)} />
    </AppShell>
  );
}

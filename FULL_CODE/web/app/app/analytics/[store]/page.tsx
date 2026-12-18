import { use } from "react";
import { AnalyticsView } from "@/components/analytics/AnalyticsView";

export default function StoreAnalyticsPage({
  params,
}: {
  params: Promise<{ store: string }>;
}) {
  const { store } = use(params);
  return <AnalyticsView initialStoreId={decodeURIComponent(store)} />;
}

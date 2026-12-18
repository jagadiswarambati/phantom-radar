import { use } from "react";
import { StoreHealthView } from "@/components/insights/StoreHealthView";

export default function StoreHealthDetailPage({
  params,
}: {
  params: Promise<{ store: string }>;
}) {
  const { store } = use(params);
  return <StoreHealthView initialStoreId={decodeURIComponent(store)} />;
}

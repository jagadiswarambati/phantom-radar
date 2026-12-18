import { AppShell } from "@/components/AppShell";
import { ImpactView } from "@/components/impact/ImpactView";

export default function ImpactPage() {
  return (
    <AppShell activePath="/app/impact">
      <ImpactView />
    </AppShell>
  );
}

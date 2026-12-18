import { AppShell } from "@/components/AppShell";
import { ArchitectureView } from "@/components/architecture/ArchitectureView";

export default function ArchitecturePage() {
  return (
    <AppShell activePath="/app/architecture">
      <ArchitectureView />
    </AppShell>
  );
}

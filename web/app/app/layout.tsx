import { cookies } from "next/headers";
import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { RouteTransition } from "@/components/shell/RouteTransition";
import { PageLoadingState } from "@/components/ui";
import {
  SIDEBAR_COLLAPSED_COOKIE,
  parseSidebarCollapsedCookie,
} from "@/lib/nav";

async function AppLayoutWithCookie({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const initialCollapsed = parseSidebarCollapsedCookie(
    cookieStore.get(SIDEBAR_COLLAPSED_COOKIE)?.value,
  );
  return (
    <AppShell initialCollapsed={initialCollapsed}>
      <RouteTransition>{children}</RouteTransition>
    </AppShell>
  );
}

export default function AppSegmentLayout({ children }: LayoutProps<"/app">) {
  return (
    <Suspense
      fallback={
        <div className="min-h-svh bg-[var(--bg-paper)] p-6 text-[var(--ink)]">
          <PageLoadingState label="Loading workspace shell…" />
        </div>
      }
    >
      <AppLayoutWithCookie>{children}</AppLayoutWithCookie>
    </Suspense>
  );
}

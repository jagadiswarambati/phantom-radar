import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Bricolage_Grotesque, DM_Sans, JetBrains_Mono } from "next/font/google";
import { Suspense, type ReactNode } from "react";
import { WakeGate } from "@/components/interact";
import { ThemeProvider } from "@/components/ThemeProvider";
import {
  THEME_COOKIE_NAME,
  dataThemeAttributeValue,
  normalizeThemePreference,
} from "@/lib/theme";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "600"],
});

export const metadata: Metadata = {
  title: "Phantom Radar — Daily Shelf Verification",
  description:
    "Find the shelves your inventory system thinks are full, ranked daily up to yesterday.",
};

const NOSCRIPT_WAKE_CSS =
  "html[data-wake='asleep'] body > *, [data-reveal], .pr-split-word { opacity: 1 !important; transform: none !important; pointer-events: auto !important; }";

async function ThemedHtml({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const initialPreference = normalizeThemePreference(
    cookieStore.get(THEME_COOKIE_NAME)?.value,
  );
  const dataTheme = dataThemeAttributeValue(initialPreference);

  return (
    <html
      lang="en"
      data-theme={dataTheme}
      data-wake="asleep"
      className={`${bricolage.variable} ${dmSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[var(--bg-paper)] text-[var(--ink)] font-sans">
        <noscript>
          <style>{NOSCRIPT_WAKE_CSS}</style>
        </noscript>
        <WakeGate />
        <ThemeProvider initialPreference={initialPreference}>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}

/**
 * Under Next.js 16 `cacheComponents: true`, `cookies()` is dynamic and must be
 * read inside `<Suspense>`. The static shell fallback cannot read the theme
 * cookie without breaking prerendering or relaxing the inline-script CSP, so
 * explicit-theme visitors keep the `prefers-color-scheme` CSS fallback briefly
 * until `<ThemedHtml>` streams in. Both branches ship `data-wake="asleep"` so
 * React never rewrites the wake attribute during hydration.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense
      fallback={
        <html
          lang="en"
          data-wake="asleep"
          className={`${bricolage.variable} ${dmSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
        >
          <body className="min-h-full bg-[var(--bg-paper)] text-[var(--ink)] font-sans">
            <noscript>
              <style>{NOSCRIPT_WAKE_CSS}</style>
            </noscript>
            <WakeGate />
            {children}
          </body>
        </html>
      }
    >
      <ThemedHtml>{children}</ThemedHtml>
    </Suspense>
  );
}

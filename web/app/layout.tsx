import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Bricolage_Grotesque, DM_Sans, JetBrains_Mono } from "next/font/google";
import { Suspense, type ReactNode } from "react";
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
      className={`${bricolage.variable} ${dmSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[var(--bg-paper)] text-[var(--ink)] font-sans">
        <ThemeProvider initialPreference={initialPreference}>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense
      fallback={
        <html
          lang="en"
          className={`${bricolage.variable} ${dmSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
        >
          <body className="min-h-full bg-[var(--bg-paper)] text-[var(--ink)] font-sans">
            {children}
          </body>
        </html>
      }
    >
      <ThemedHtml>{children}</ThemedHtml>
    </Suspense>
  );
}

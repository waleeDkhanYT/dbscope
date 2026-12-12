import * as React from "react";
import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { cookies } from "next/headers";
import "@/env";
import { cn } from "@/lib/utils";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans-ui",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono-ui",
  display: "swap",
});

export const metadata: Metadata = {
  title: "dbscope — Read-only database inspector",
  description: "Read-only schema introspection for PostgreSQL and MongoDB.",
};

async function ThemeHtml({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const themeCookie = cookieStore.get("dbscope_theme")?.value;
  const themeClass =
    themeCookie === "dark" ? "dark" : themeCookie === "light" ? "light" : "";

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        inter.variable,
        jetbrainsMono.variable,
        themeClass,
        "h-full"
      )}
    >
      <body
        suppressHydrationWarning
        className="min-h-full bg-background font-sans text-foreground selection:bg-accent/20 selection:text-foreground"
      >
        {children}
      </body>
    </html>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <React.Suspense
      fallback={
        <html
          lang="en"
          suppressHydrationWarning
          className={cn(inter.variable, jetbrainsMono.variable, "h-full")}
        >
          <body
            suppressHydrationWarning
            className="min-h-full bg-background font-sans text-foreground selection:bg-accent/20 selection:text-foreground"
          >
            {children}
          </body>
        </html>
      }
    >
      <ThemeHtml>{children}</ThemeHtml>
    </React.Suspense>
  );
}

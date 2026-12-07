import * as React from "react";
import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { cookies } from "next/headers";
import "@/env";
import { cn } from "@/lib/utils";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-sans",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "dbscope",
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
        ibmPlexSans.variable,
        ibmPlexMono.variable,
        themeClass,
        "h-full"
      )}
    >
      <body
        suppressHydrationWarning
        className="min-h-full bg-background font-sans text-foreground"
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
          className={cn(ibmPlexSans.variable, ibmPlexMono.variable, "h-full")}
        >
          <body
            suppressHydrationWarning
            className="min-h-full bg-background font-sans text-foreground"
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

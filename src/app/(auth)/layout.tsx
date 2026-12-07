import * as React from "react";
import { cookies } from "next/headers";
import { AppShell } from "@/components/layout";
import type { ThemePreference } from "@/components/layout";

async function AuthLayoutShell({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const themeCookie = cookieStore.get("dbscope_theme")?.value;
  const initialTheme: ThemePreference =
    themeCookie === "dark"
      ? "dark"
      : themeCookie === "light"
        ? "light"
        : "system";

  return (
    <AppShell initialTheme={initialTheme} className="flex items-start pt-10">
      <div className="w-full max-w-md">{children}</div>
    </AppShell>
  );
}

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <React.Suspense fallback={null}>
      <AuthLayoutShell>{children}</AuthLayoutShell>
    </React.Suspense>
  );
}

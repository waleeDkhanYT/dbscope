import * as React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell, type ThemePreference } from "@/components/layout";
import { AdminSidebarNav } from "@/features/admin/components/admin-sidebar-nav";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { AuthGuardError, requireReadySuperAdmin } from "@/server/auth";

async function AdminLayoutGate({ children }: { children: React.ReactNode }) {
  let session;
  try {
    session = await requireReadySuperAdmin();
  } catch (err) {
    if (err instanceof AuthGuardError) {
      if (
        err.code === "PASSWORD_CHANGE_REQUIRED" ||
        err.code === "TWO_FACTOR_REQUIRED"
      ) {
        redirect("/setup-security");
      }
      if (err.code === "FORBIDDEN") {
        redirect("/inspector");
      }
    }
    redirect("/login");
  }

  const cookieStore = await cookies();
  const themeCookie = cookieStore.get("dbscope_theme")?.value;
  const initialTheme: ThemePreference =
    themeCookie === "dark"
      ? "dark"
      : themeCookie === "light"
        ? "light"
        : "system";

  return (
    <AppShell
      initialTheme={initialTheme}
      sidebar={<AdminSidebarNav />}
      userMenu={
        <div className="flex items-center gap-2">
          <span className="hidden font-mono text-xs text-muted-foreground sm:inline">
            {session.user.email}
          </span>
          <LogoutButton />
        </div>
      }
    >
      {children}
    </AppShell>
  );
}

export default function AdminGroupLayout({ children }: LayoutProps<"/">) {
  return (
    <React.Suspense fallback={null}>
      <AdminLayoutGate>{children}</AdminLayoutGate>
    </React.Suspense>
  );
}

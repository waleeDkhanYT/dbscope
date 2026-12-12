import * as React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  AppShell,
  UserAvatarMenu,
  type ThemePreference,
} from "@/components/layout";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminPageSkeleton } from "@/features/admin/components/admin-page-skeleton";
import { AdminSidebarNav } from "@/features/admin/components/admin-sidebar-nav";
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
        <UserAvatarMenu
          name={session.user.name}
          email={session.user.email}
          role={session.user.role}
          initialTheme={initialTheme}
        />
      }
    >
      {children}
    </AppShell>
  );
}

export default function AdminGroupLayout({ children }: LayoutProps<"/">) {
  return (
    <React.Suspense
      fallback={
        <AppShell
          sidebar={
            <div className="space-y-2 p-4">
              <Skeleton className="h-4 w-28 rounded" />
              <Skeleton className="h-9 w-full rounded-lg" />
              <Skeleton className="h-9 w-full rounded-lg" />
              <Skeleton className="h-9 w-full rounded-lg" />
            </div>
          }
        >
          <AdminPageSkeleton />
        </AppShell>
      }
    >
      <AdminLayoutGate>{children}</AdminLayoutGate>
    </React.Suspense>
  );
}

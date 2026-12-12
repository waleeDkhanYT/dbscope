import * as React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  AppShell,
  UserAvatarMenu,
  type ThemePreference,
} from "@/components/layout";
import { QueryProvider } from "@/components/layout/query-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { AuthGuardError, requireReadyUser } from "@/server/auth";

async function AuthenticatedAppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  let session;
  try {
    session = await requireReadyUser();
  } catch (err) {
    if (err instanceof AuthGuardError) {
      if (
        err.code === "PASSWORD_CHANGE_REQUIRED" ||
        err.code === "TWO_FACTOR_REQUIRED"
      ) {
        redirect("/setup-security");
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
    <QueryProvider>
      <AppShell
        initialTheme={initialTheme}
        className="p-0 md:p-0"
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
    </QueryProvider>
  );
}

export default function AppGroupLayout({ children }: LayoutProps<"/">) {
  return (
    <React.Suspense
      fallback={
        <AppShell className="p-0 md:p-0">
          <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-12">
            <Skeleton className="mx-auto h-8 w-56 rounded-md" />
            <Skeleton className="h-40 w-full rounded-2xl" />
          </div>
        </AppShell>
      }
    >
      <AuthenticatedAppShell>{children}</AuthenticatedAppShell>
    </React.Suspense>
  );
}

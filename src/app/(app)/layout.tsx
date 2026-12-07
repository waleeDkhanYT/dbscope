import * as React from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell, type ThemePreference } from "@/components/layout";
import { QueryProvider } from "@/components/layout/query-provider";
import { LogoutButton } from "@/features/auth/components/logout-button";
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
          <div className="flex items-center gap-2">
            {session.user.role === "super_admin" ? (
              <Link
                href="/admin"
                className="rounded-[4px] border border-border px-2 py-1 text-xs font-medium text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                Admin
              </Link>
            ) : null}
            <span className="hidden font-mono text-xs text-muted-foreground sm:inline">
              {session.user.email}
            </span>
            <LogoutButton />
          </div>
        }
      >
        {children}
      </AppShell>
    </QueryProvider>
  );
}

export default function AppGroupLayout({ children }: LayoutProps<"/">) {
  return (
    <React.Suspense fallback={null}>
      <AuthenticatedAppShell>{children}</AuthenticatedAppShell>
    </React.Suspense>
  );
}

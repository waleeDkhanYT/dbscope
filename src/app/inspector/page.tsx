import * as React from "react";
import { redirect } from "next/navigation";
import { AppShell, EmptyState, PageHeader } from "@/components/layout";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { AuthGuardError, requireReadyUser } from "@/server/auth";

async function InspectorGate() {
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

  return (
    <AppShell
      userMenu={
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">
            {session.user.email}
          </span>
          <LogoutButton />
        </div>
      }
    >
      <div className="space-y-6">
        <PageHeader
          title="Inspector"
          description="Paste a PostgreSQL or MongoDB connection string to inspect schema metadata."
        />
        <EmptyState
          title="No target database connected"
          description="Inspector workspace will be wired here. Connection strings are held in memory for a single request and never stored."
        />
      </div>
    </AppShell>
  );
}

export default function InspectorPage() {
  return (
    <React.Suspense fallback={null}>
      <InspectorGate />
    </React.Suspense>
  );
}

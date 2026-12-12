import * as React from "react";
import { PageHeader } from "@/components/layout";
import { AdminPageSkeleton } from "@/features/admin/components/admin-page-skeleton";
import { OwnSecurityManager } from "@/features/admin/components/own-security-manager";
import { listOwnSessions } from "@/features/admin/services";
import { requireReadySuperAdmin } from "@/server/auth";

async function AdminSecurityContent() {
  const session = await requireReadySuperAdmin();
  const sessions = await listOwnSessions(session.user.id, session.session.id);

  return (
    <OwnSecurityManager
      userEmail={session.user.email}
      twoFactorEnabled={Boolean(session.user.twoFactorEnabled)}
      sessions={sessions}
    />
  );
}

export default function AdminSecurityPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Own security"
        description="Manage your administrator password, two-factor status, and active sessions."
      />
      <React.Suspense fallback={<AdminPageSkeleton />}>
        <AdminSecurityContent />
      </React.Suspense>
    </div>
  );
}

import * as React from "react";
import { PageHeader } from "@/components/layout";
import { AdminPageSkeleton } from "@/features/admin/components/admin-page-skeleton";
import { UsersManager } from "@/features/admin/components/users-manager";
import {
  getAdminControlsState,
  listAdminUsers,
} from "@/features/admin/services";
import { requireReadySuperAdmin } from "@/server/auth";

async function AdminUsersContent() {
  const session = await requireReadySuperAdmin();
  const [users, controls] = await Promise.all([
    listAdminUsers(),
    getAdminControlsState(),
  ]);

  return (
    <UsersManager
      users={users}
      currentUserId={session.user.id}
      defaultQuota={controls.defaultDailyQuota}
    />
  );
}

export default function AdminUsersPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Manage user accounts, suspension status, daily quotas, and authentication resets."
      />
      <React.Suspense fallback={<AdminPageSkeleton />}>
        <AdminUsersContent />
      </React.Suspense>
    </div>
  );
}

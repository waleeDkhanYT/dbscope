import { PageHeader } from "@/components/layout";
import { UsersManager } from "@/features/admin/components/users-manager";
import {
  getAdminControlsState,
  listAdminUsers,
} from "@/features/admin/services";
import { requireReadySuperAdmin } from "@/server/auth";

export default async function AdminUsersPage() {
  const session = await requireReadySuperAdmin();
  const [users, controls] = await Promise.all([
    listAdminUsers(),
    getAdminControlsState(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Manage user accounts, suspension status, daily quotas, and authentication resets."
      />
      <UsersManager
        users={users}
        currentUserId={session.user.id}
        defaultQuota={controls.defaultDailyQuota}
      />
    </div>
  );
}

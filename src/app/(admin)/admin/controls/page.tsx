import { PageHeader } from "@/components/layout";
import { ControlsManager } from "@/features/admin/components/controls-manager";
import { getAdminControlsState } from "@/features/admin/services";
import { requireReadySuperAdmin } from "@/server/auth";

export default async function AdminControlsPage() {
  await requireReadySuperAdmin();
  const state = await getAdminControlsState();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Controls"
        description="Global kill switch, hashed host blocklist, default quotas, and environment host allowlists."
      />
      <ControlsManager state={state} />
    </div>
  );
}

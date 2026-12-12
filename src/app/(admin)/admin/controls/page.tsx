import * as React from "react";
import { PageHeader } from "@/components/layout";
import { AdminPageSkeleton } from "@/features/admin/components/admin-page-skeleton";
import { ControlsManager } from "@/features/admin/components/controls-manager";
import { getAdminControlsState } from "@/features/admin/services";
import { requireReadySuperAdmin } from "@/server/auth";

async function AdminControlsContent() {
  await requireReadySuperAdmin();
  const state = await getAdminControlsState();
  return <ControlsManager state={state} />;
}

export default function AdminControlsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Controls"
        description="Global kill switch, hashed host blocklist, default quotas, and environment host allowlists."
      />
      <React.Suspense fallback={<AdminPageSkeleton />}>
        <AdminControlsContent />
      </React.Suspense>
    </div>
  );
}

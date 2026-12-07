import { PageHeader } from "@/components/layout";
import { OwnSecurityManager } from "@/features/admin/components/own-security-manager";
import { listOwnSessions } from "@/features/admin/services";
import { requireReadySuperAdmin } from "@/server/auth";

export default async function AdminSecurityPage() {
  const session = await requireReadySuperAdmin();
  const sessions = await listOwnSessions(session.user.id, session.session.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Own security"
        description="Manage your administrator password, two-factor status, and active sessions."
      />
      <OwnSecurityManager
        userEmail={session.user.email}
        twoFactorEnabled={Boolean(session.user.twoFactorEnabled)}
        sessions={sessions}
      />
    </div>
  );
}

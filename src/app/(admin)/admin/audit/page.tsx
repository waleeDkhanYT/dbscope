import * as React from "react";
import { PageHeader } from "@/components/layout";
import { AdminPageSkeleton } from "@/features/admin/components/admin-page-skeleton";
import { AuditFiltersBar } from "@/features/admin/components/audit-filters-bar";
import { AuditLogTable } from "@/features/admin/components/audit-log-table";
import { listAdminAuditLogs } from "@/features/admin/services";
import { formatCount } from "@/lib/format";
import { requireReadySuperAdmin } from "@/server/auth";

async function AdminAuditContent({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    engine?: string;
    status?: string;
    from?: string;
    to?: string;
  }>;
}) {
  await requireReadySuperAdmin();
  const params = await searchParams;
  const qFilter = params.q?.trim() || "";
  const categoryFilter =
    params.category === "auth" ||
    params.category === "inspector" ||
    params.category === "admin"
      ? params.category
      : undefined;
  const engineFilter =
    params.engine === "postgres" || params.engine === "mongo"
      ? params.engine
      : undefined;
  const statusFilter =
    params.status === "success" || params.status === "failed"
      ? params.status
      : undefined;
  const fromFilter = params.from?.trim() || "";
  const toFilter = params.to?.trim() || "";

  const auditPage = await listAdminAuditLogs({
    q: qFilter || undefined,
    category: categoryFilter,
    engine: engineFilter,
    status: statusFilter,
    from: fromFilter || undefined,
    to: toFilter || undefined,
  });

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
          <p className="text-xs font-medium text-muted-foreground">
            Matched events
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
            {formatCount(auditPage.entries.length)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
          <p className="text-xs font-medium text-muted-foreground">
            Login failures
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
            {formatCount(auditPage.loginFailuresCount)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
          <p className="text-xs font-medium text-muted-foreground">
            Login lockouts
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
            {formatCount(auditPage.loginLockoutsCount)}
          </p>
        </div>
      </div>

      <AuditFiltersBar
        initialQ={qFilter}
        initialCategory={categoryFilter ?? ""}
        initialEngine={engineFilter ?? ""}
        initialStatus={statusFilter ?? ""}
        initialFrom={fromFilter}
        initialTo={toFilter}
      />

      <AuditLogTable entries={auditPage.entries} />
    </>
  );
}

export default function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    engine?: string;
    status?: string;
    from?: string;
    to?: string;
  }>;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit log"
        description="Append-only security and activity log recording authentication, introspection, and administration events."
      />
      <React.Suspense fallback={<AdminPageSkeleton />}>
        <AdminAuditContent searchParams={searchParams} />
      </React.Suspense>
    </div>
  );
}

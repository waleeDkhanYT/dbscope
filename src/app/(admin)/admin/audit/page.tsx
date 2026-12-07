import {
  DataTable,
  PageHeader,
  TypeBadge,
  type DataTableColumn,
} from "@/components/layout";
import { listAdminAuditLogs } from "@/features/admin/services";
import type { AdminAuditEntry } from "@/features/admin/types";
import { formatCount } from "@/lib/format";
import { requireReadySuperAdmin } from "@/server/auth";

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; from?: string; to?: string }>;
}) {
  await requireReadySuperAdmin();
  const params = await searchParams;
  const auditPage = await listAdminAuditLogs({
    action: params.action?.trim() || undefined,
    from: params.from?.trim() || undefined,
    to: params.to?.trim() || undefined,
  });

  const cols: DataTableColumn<AdminAuditEntry>[] = [
    {
      key: "time",
      header: "Timestamp",
      render: (r) => (
        <span className="font-mono text-xs text-muted-foreground">
          {r.createdAt.slice(0, 19).replace("T", " ")} UTC
        </span>
      ),
    },
    {
      key: "actor",
      header: "Actor",
      render: (r) => (
        <span className="font-mono text-xs">{r.actorEmail ?? "system"}</span>
      ),
    },
    {
      key: "action",
      header: "Action",
      render: (r) => <TypeBadge label={r.action} category="other" />,
    },
    {
      key: "target",
      header: "Target user",
      render: (r) => (
        <span className="font-mono text-xs text-muted-foreground">
          {r.targetUserId ? `${r.targetUserId.slice(0, 8)}…` : "—"}
        </span>
      ),
    },
    {
      key: "ip",
      header: "IP hash",
      render: (r) => (
        <span className="font-mono text-xs text-muted-foreground">
          {r.ipHashPrefix ? `${r.ipHashPrefix}…` : "—"}
        </span>
      ),
    },
    {
      key: "meta",
      header: "Metadata",
      render: (r) => (
        <span className="font-mono text-xs text-muted-foreground">
          {Object.keys(r.metadata).length > 0
            ? JSON.stringify(r.metadata)
            : "—"}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit log"
        description="Append-only security and administration log. Protected against updates and deletes at the database layer."
      />

      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="rounded-[6px] border border-border bg-surface p-3">
          <p className="text-xs text-muted-foreground">Login failures</p>
          <p className="mt-1 font-mono text-base font-semibold tabular-nums">
            {formatCount(auditPage.loginFailuresCount)}
          </p>
        </div>
        <div className="rounded-[6px] border border-border bg-surface p-3">
          <p className="text-xs text-muted-foreground">Login lockouts</p>
          <p className="mt-1 font-mono text-base font-semibold tabular-nums">
            {formatCount(auditPage.loginLockoutsCount)}
          </p>
        </div>
      </div>

      <form
        method="GET"
        className="flex flex-wrap items-end gap-2 rounded-[6px] border border-border bg-surface p-3 text-xs"
      >
        <label className="space-y-1">
          <span className="block text-muted-foreground">Action</span>
          <input
            type="text"
            name="action"
            defaultValue={params.action ?? ""}
            placeholder="admin.user.create"
            className="h-7 rounded-[4px] border border-border bg-background px-2 font-mono text-xs text-foreground"
          />
        </label>
        <label className="space-y-1">
          <span className="block text-muted-foreground">From (ISO date)</span>
          <input
            type="date"
            name="from"
            defaultValue={params.from ?? ""}
            className="h-7 rounded-[4px] border border-border bg-background px-2 font-mono text-xs text-foreground"
          />
        </label>
        <label className="space-y-1">
          <span className="block text-muted-foreground">To (ISO date)</span>
          <input
            type="date"
            name="to"
            defaultValue={params.to ?? ""}
            className="h-7 rounded-[4px] border border-border bg-background px-2 font-mono text-xs text-foreground"
          />
        </label>
        <button
          type="submit"
          className="h-7 cursor-pointer rounded-[4px] bg-accent px-3 text-xs font-medium text-accent-foreground hover:bg-accent/90"
        >
          Filter
        </button>
      </form>

      <DataTable
        columns={cols}
        rows={auditPage.entries}
        getRowKey={(r) => r.id}
        emptyTitle="No audit entries"
        emptyDescription="No audit entries matched the selected filters."
      />
    </div>
  );
}

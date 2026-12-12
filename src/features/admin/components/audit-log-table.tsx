"use client";

import * as React from "react";
import { Eye } from "lucide-react";
import {
  DataTable,
  TypeBadge,
  type DataTableColumn,
} from "@/components/layout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { AdminAuditEntry } from "@/features/admin/types";

function getActionCategory(
  action: string
): "identifier" | "binary" | "boolean" | "other" {
  if (action.endsWith(".failed") || action.endsWith(".locked")) {
    return "binary";
  }
  if (action.startsWith("auth.")) {
    return "boolean";
  }
  if (action.startsWith("inspector.") || action.startsWith("admin.")) {
    return "identifier";
  }
  return "other";
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = React.useState(true);

  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return isDesktop;
}

function AuditEntryDetails({ entry }: { entry: AdminAuditEntry }) {
  const metadataEntries = Object.entries(entry.metadata);

  return (
    <div className="space-y-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 p-3.5">
        <TypeBadge
          label={entry.action}
          category={getActionCategory(entry.action)}
        />
        <span className="font-mono text-xs text-muted-foreground">
          {entry.createdAt.slice(0, 19).replace("T", " ")} UTC
        </span>
      </div>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <dt className="text-xs font-medium text-muted-foreground">Actor</dt>
          <dd className="mt-1 space-y-0.5">
            {entry.actorEmail ? (
              <>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-foreground">
                    {entry.actorName ?? entry.actorEmail}
                  </span>
                  {entry.actorRole ? (
                    <span className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      {entry.actorRole}
                    </span>
                  ) : null}
                </div>
                <p className="font-mono text-xs text-muted-foreground">
                  {entry.actorEmail}
                </p>
                {entry.actorUserId ? (
                  <p className="font-mono text-[11px] text-muted-foreground/80">
                    ID: {entry.actorUserId}
                  </p>
                ) : null}
              </>
            ) : (
              <span className="font-mono text-xs text-muted-foreground">
                System / Unauthenticated
              </span>
            )}
          </dd>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <dt className="text-xs font-medium text-muted-foreground">
            Target user
          </dt>
          <dd className="mt-1 space-y-0.5">
            {entry.targetUserEmail ? (
              <>
                <p className="font-medium text-foreground">
                  {entry.targetUserName ?? entry.targetUserEmail}
                </p>
                <p className="font-mono text-xs text-muted-foreground">
                  {entry.targetUserEmail}
                </p>
                {entry.targetUserId ? (
                  <p className="font-mono text-[11px] text-muted-foreground/80">
                    ID: {entry.targetUserId}
                  </p>
                ) : null}
              </>
            ) : entry.targetUserId ? (
              <span className="font-mono text-xs text-muted-foreground">
                {entry.targetUserId}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">None</span>
            )}
          </dd>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <dt className="text-xs font-medium text-muted-foreground">
            Client context
          </dt>
          <dd className="mt-1.5 space-y-1.5">
            <div className="text-xs">
              <span className="text-muted-foreground">Device: </span>
              <span className="font-medium text-foreground">
                {entry.deviceName ?? "Unknown device"}
              </span>
            </div>
            <div className="font-mono text-xs">
              <span className="text-muted-foreground">IP: </span>
              <span className="text-foreground">
                {entry.ipAddress ?? "—"}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
              <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-muted-foreground">
                IP hash: {entry.ipHashPrefix ? `${entry.ipHashPrefix}…` : "—"}
              </span>
              <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-muted-foreground">
                UA hash:{" "}
                {entry.userAgentHashPrefix
                  ? `${entry.userAgentHashPrefix}…`
                  : "—"}
              </span>
            </div>
          </dd>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <dt className="text-xs font-medium text-muted-foreground">
            Event ID
          </dt>
          <dd className="mt-1.5 font-mono text-xs break-all text-foreground">
            {entry.id}
          </dd>
        </div>
      </dl>

      <div className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Metadata
        </h3>
        {metadataEntries.length === 0 ? (
          <p className="rounded-xl border border-border bg-muted/30 p-3.5 text-xs text-muted-foreground">
            No additional metadata recorded for this event.
          </p>
        ) : (
          <div className="divide-y divide-border rounded-xl border border-border bg-surface">
            {metadataEntries.map(([key, value]) => (
              <div
                key={key}
                className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-xs"
              >
                <span className="font-mono text-muted-foreground">{key}</span>
                <span className="font-mono font-medium break-all text-foreground">
                  {String(value)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AuditLogTable({
  entries,
}: {
  entries: ReadonlyArray<AdminAuditEntry>;
}) {
  const [selected, setSelected] = React.useState<AdminAuditEntry | null>(null);
  const isDesktop = useIsDesktop();

  const cols: DataTableColumn<AdminAuditEntry>[] = [
    {
      key: "time",
      header: "Timestamp",
      render: (r) => (
        <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">
          {r.createdAt.slice(0, 19).replace("T", " ")} UTC
        </span>
      ),
    },
    {
      key: "actor",
      header: "Actor",
      render: (r) =>
        r.actorEmail ? (
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">
              {r.actorName ?? r.actorEmail}
            </p>
            <p className="truncate font-mono text-xs text-muted-foreground">
              {r.actorEmail}
            </p>
          </div>
        ) : (
          <span className="font-mono text-xs text-muted-foreground">
            System / Unauthenticated
          </span>
        ),
    },
    {
      key: "action",
      header: "Action",
      render: (r) => (
        <TypeBadge label={r.action} category={getActionCategory(r.action)} />
      ),
    },
    {
      key: "target",
      header: "Target",
      render: (r) =>
        r.targetUserEmail ? (
          <span className="font-mono text-xs text-foreground">
            {r.targetUserEmail}
          </span>
        ) : r.targetUserId ? (
          <span className="font-mono text-xs text-muted-foreground">
            {r.targetUserId.slice(0, 8)}…
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: "client",
      header: "IP & Device",
      render: (r) => (
        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-xs font-medium text-foreground">
            {r.deviceName ?? "Unknown device"}
          </p>
          <p className="truncate font-mono text-[11px] text-muted-foreground">
            {r.ipAddress ?? (r.ipHashPrefix ? `#${r.ipHashPrefix}…` : "—")}
          </p>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) => (
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          onClick={() => setSelected(r)}
          title="View audit details"
          aria-label={`View audit details for ${r.action}`}
        >
          <Eye className="size-3.5" aria-hidden="true" />
        </Button>
      ),
    },
  ];

  return (
    <>
      <DataTable
        columns={cols}
        rows={entries}
        getRowKey={(r) => r.id}
        emptyTitle="No audit entries"
        emptyDescription="No audit entries matched the selected filters."
      />

      {isDesktop ? (
        <Dialog
          open={selected !== null}
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
        >
          <DialogContent className="max-h-[85vh] overflow-y-auto p-6 sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>Audit event details</DialogTitle>
              <DialogDescription>
                Full metadata-only record for this activity event.
              </DialogDescription>
            </DialogHeader>
            {selected ? <AuditEntryDetails entry={selected} /> : null}
          </DialogContent>
        </Dialog>
      ) : (
        <Sheet
          open={selected !== null}
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
        >
          <SheetContent
            side="bottom"
            className="max-h-[85vh] overflow-y-auto rounded-t-2xl p-5"
          >
            <SheetHeader className="pb-4 text-left">
              <SheetTitle>Audit event details</SheetTitle>
              <SheetDescription>
                Full metadata-only record for this activity event.
              </SheetDescription>
            </SheetHeader>
            {selected ? <AuditEntryDetails entry={selected} /> : null}
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}

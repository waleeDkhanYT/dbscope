"use client";

import * as React from "react";
import {
  CodeBlock,
  DataTable,
  EmptyState,
  TypeBadge,
  type DataTableColumn,
} from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyIdentButton } from "@/features/inspector/components/copy-ident-button";
import { PgErdView } from "@/features/inspector/postgres/components/pg-erd-view";
import type { PgSelection } from "@/features/inspector/postgres/components/pg-sidebar-tree";
import { generateCreateTableDdl } from "@/features/inspector/postgres/ddl";
import type {
  PgColumn,
  PgConstraint,
  PgIndex,
  PgPolicy,
  PgRelation,
  PgSnapshot,
  PgTable,
  PgTrigger,
} from "@/features/inspector/postgres/types";
import { formatBytes, formatCount } from "@/lib/format";

const PAGE_SIZE = 50;

export function PgDetailView({
  snapshot,
  selection,
  onSelect,
}: {
  snapshot: PgSnapshot;
  selection: PgSelection;
  onSelect: (next: PgSelection) => void;
}) {
  const [tablePage, setTablePage] = React.useState(0);
  const [colPageState, setColPageState] = React.useState<{
    key: string;
    page: number;
  }>({ key: "", page: 0 });

  const selectedTable = React.useMemo<PgTable | null>(() => {
    if (selection.kind !== "table") return null;
    return (
      snapshot.tables.find(
        (t) => `${t.schema}.${t.name}` === selection.tableId
      ) ?? null
    );
  }, [selection, snapshot.tables]);

  const currentTableKey = selectedTable
    ? `${selectedTable.schema}.${selectedTable.name}`
    : "";
  const colPage =
    colPageState.key === currentTableKey ? colPageState.page : 0;
  const setColPage = React.useCallback(
    (updater: (prev: number) => number) => {
      setColPageState((prev) => ({
        key: currentTableKey,
        page: updater(prev.key === currentTableKey ? prev.page : 0),
      }));
    },
    [currentTableKey]
  );

  if (selection.kind === "erd") {
    return (
      <PgErdView
        snapshot={snapshot}
        selectedTableId={null}
        onSelectTable={(tableId) => onSelect({ kind: "table", tableId })}
      />
    );
  }

  if (selection.kind === "overview" || !selectedTable) {
    const totalBytes = snapshot.tables.reduce((acc, t) => acc + t.totalBytes, 0);
    const totalRows = snapshot.tables.reduce((acc, t) => acc + t.rowEstimate, 0);
    const totalCols = snapshot.tables.reduce(
      (acc, t) => acc + t.columns.length,
      0
    );
    const pagedTables = snapshot.tables.slice(
      tablePage * PAGE_SIZE,
      (tablePage + 1) * PAGE_SIZE
    );
    const totalPages = Math.max(1, Math.ceil(snapshot.tables.length / PAGE_SIZE));

    const overviewCols: DataTableColumn<PgTable>[] = [
      {
        key: "name",
        header: "Object",
        render: (row) => (
          <div className="flex items-center gap-1.5 font-mono text-xs">
            <button
              type="button"
              onClick={() =>
                onSelect({
                  kind: "table",
                  tableId: `${row.schema}.${row.name}`,
                })
              }
              className="cursor-pointer text-left font-medium text-accent underline-offset-4 hover:underline focus-visible:rounded-[4px] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {row.schema}.{row.name}
            </button>
            <CopyIdentButton value={`${row.schema}.${row.name}`} />
          </div>
        ),
      },
      {
        key: "kind",
        header: "Kind",
        render: (row) => <TypeBadge label={row.kind} category="other" />,
      },
      {
        key: "cols",
        header: "Cols",
        align: "right",
        render: (row) => (
          <span className="font-mono text-xs">
            {formatCount(row.columns.length)}
          </span>
        ),
      },
      {
        key: "idx",
        header: "Indexes",
        align: "right",
        render: (row) => (
          <span className="font-mono text-xs">
            {formatCount(row.indexes.length)}
          </span>
        ),
      },
      {
        key: "rows",
        header: "Est. rows",
        align: "right",
        render: (row) => (
          <span className="font-mono text-xs">
            {formatCount(row.rowEstimate)}
          </span>
        ),
      },
      {
        key: "size",
        header: "Total size",
        align: "right",
        render: (row) => (
          <span className="font-mono text-xs">
            {formatBytes(row.totalBytes)}
          </span>
        ),
      },
      {
        key: "rls",
        header: "RLS",
        render: (row) => (
          <TypeBadge
            label={row.rlsEnabled ? "on" : "off"}
            category={row.rlsEnabled ? "identifier" : "other"}
          />
        ),
      },
    ];

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              Schema overview
            </h2>
            <p className="text-xs text-muted-foreground">
              Select any table from the sidebar or below to inspect columns,
              constraints, indexes, triggers, policies, and DDL.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onSelect({ kind: "erd" })}
          >
            Open ERD ({snapshot.relations.length} FKs)
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-[6px] border border-border bg-surface p-3">
            <p className="text-[11px] text-muted-foreground">Schemas</p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums">
              {formatCount(snapshot.schemas.length)}
            </p>
          </div>
          <div className="rounded-[6px] border border-border bg-surface p-3">
            <p className="text-[11px] text-muted-foreground">Tables & views</p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums">
              {formatCount(snapshot.tables.length)}
            </p>
          </div>
          <div className="rounded-[6px] border border-border bg-surface p-3">
            <p className="text-[11px] text-muted-foreground">Columns</p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums">
              {formatCount(totalCols)}
            </p>
          </div>
          <div className="rounded-[6px] border border-border bg-surface p-3">
            <p className="text-[11px] text-muted-foreground">FK relations</p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums">
              {formatCount(snapshot.relations.length)}
            </p>
          </div>
          <div className="rounded-[6px] border border-border bg-surface p-3">
            <p className="text-[11px] text-muted-foreground">Est. rows</p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums">
              {formatCount(totalRows)}
            </p>
          </div>
          <div className="rounded-[6px] border border-border bg-surface p-3">
            <p className="text-[11px] text-muted-foreground">Total size</p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums">
              {formatBytes(totalBytes)}
            </p>
          </div>
        </div>

        <DataTable
          columns={overviewCols}
          rows={pagedTables}
          getRowKey={(r) => `${r.schema}.${r.name}`}
          emptyTitle="No tables found"
          emptyDescription="No non-system tables, views, or materialized views were returned."
        />

        {totalPages > 1 ? (
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-mono tabular-nums">
              Page {tablePage + 1} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={tablePage === 0}
                onClick={() => setTablePage((p) => Math.max(0, p - 1))}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={tablePage + 1 >= totalPages}
                onClick={() => setTablePage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}

        {snapshot.enums.length > 0 ||
        snapshot.extensions.length > 0 ||
        snapshot.domains.length > 0 ||
        snapshot.sequences.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            {snapshot.enums.length > 0 ? (
              <div className="rounded-[6px] border border-border bg-surface p-3.5">
                <h3 className="text-xs font-semibold text-foreground">
                  Enums ({snapshot.enums.length})
                </h3>
                <ul className="mt-2 space-y-1.5 font-mono text-xs">
                  {snapshot.enums.map((e) => (
                    <li key={`${e.schema}.${e.name}`}>
                      <span className="font-medium text-foreground">
                        {e.schema}.{e.name}
                      </span>
                      <span className="ml-2 text-muted-foreground">
                        ({e.values.join(", ")})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {snapshot.extensions.length > 0 ? (
              <div className="rounded-[6px] border border-border bg-surface p-3.5">
                <h3 className="text-xs font-semibold text-foreground">
                  Extensions ({snapshot.extensions.length})
                </h3>
                <ul className="mt-2 space-y-1 font-mono text-xs">
                  {snapshot.extensions.map((ext) => (
                    <li
                      key={`${ext.schema}.${ext.name}`}
                      className="flex items-center justify-between"
                    >
                      <span>{ext.name}</span>
                      <span className="text-muted-foreground">
                        v{ext.version}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {snapshot.domains.length > 0 ? (
              <div className="rounded-[6px] border border-border bg-surface p-3.5">
                <h3 className="text-xs font-semibold text-foreground">
                  Domains ({snapshot.domains.length})
                </h3>
                <ul className="mt-2 space-y-1 font-mono text-xs">
                  {snapshot.domains.map((d) => (
                    <li
                      key={`${d.schema}.${d.name}`}
                      className="flex items-center justify-between"
                    >
                      <span>
                        {d.schema}.{d.name}
                      </span>
                      <span className="text-muted-foreground">
                        {d.dataType}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {snapshot.sequences.length > 0 ? (
              <div className="rounded-[6px] border border-border bg-surface p-3.5">
                <h3 className="text-xs font-semibold text-foreground">
                  Sequences ({snapshot.sequences.length})
                </h3>
                <ul className="mt-2 space-y-1 font-mono text-xs">
                  {snapshot.sequences.map((seq) => (
                    <li
                      key={`${seq.schema}.${seq.name}`}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate">
                        {seq.schema}.{seq.name}
                      </span>
                      <span className="shrink-0 text-muted-foreground">
                        {seq.ownedByTable
                          ? `${seq.ownedByTable}.${seq.ownedByColumn ?? ""}`
                          : seq.dataType}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  const pkCols = new Set(
    selectedTable.constraints
      .filter((c) => c.type === "PRIMARY KEY")
      .flatMap((c) => c.columns)
  );
  const fkCols = new Set(
    selectedTable.constraints
      .filter((c) => c.type === "FOREIGN KEY")
      .flatMap((c) => c.columns)
  );

  const selectedId = `${selectedTable.schema}.${selectedTable.name}`;
  const outgoingRelations = snapshot.relations.filter(
    (r) => `${r.fromSchema}.${r.fromTable}` === selectedId
  );
  const incomingRelations = snapshot.relations.filter(
    (r) => `${r.toSchema}.${r.toTable}` === selectedId
  );

  const pagedColumns = selectedTable.columns.slice(
    colPage * PAGE_SIZE,
    (colPage + 1) * PAGE_SIZE
  );
  const colPages = Math.max(
    1,
    Math.ceil(selectedTable.columns.length / PAGE_SIZE)
  );

  const columnDefs: DataTableColumn<PgColumn>[] = [
    {
      key: "ordinal",
      header: "#",
      align: "right",
      render: (col) => (
        <span className="font-mono text-xs text-muted-foreground">
          {col.ordinal}
        </span>
      ),
    },
    {
      key: "name",
      header: "Column",
      render: (col) => (
        <div className="flex items-center gap-1.5 font-mono text-xs">
          <span className="font-medium text-foreground">{col.name}</span>
          {pkCols.has(col.name) ? (
            <span className="rounded-[3px] bg-accent/15 px-1 text-[10px] font-semibold text-accent">
              PK
            </span>
          ) : null}
          {fkCols.has(col.name) ? (
            <span className="rounded-[3px] bg-muted px-1 text-[10px] font-semibold text-muted-foreground">
              FK
            </span>
          ) : null}
          <CopyIdentButton value={col.name} />
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (col) => <TypeBadge label={col.dataType} />,
    },
    {
      key: "nullable",
      header: "Null",
      render: (col) => (
        <span className="font-mono text-xs text-muted-foreground">
          {col.nullable ? "NULL" : "NOT NULL"}
        </span>
      ),
    },
    {
      key: "default",
      header: "Default / Identity",
      render: (col) => (
        <span className="font-mono text-xs text-muted-foreground">
          {col.identity
            ? `identity (${col.identity})`
            : col.generated
              ? `generated (${col.generated})`
              : (col.defaultValue ?? "—")}
        </span>
      ),
    },
    {
      key: "comment",
      header: "Comment",
      render: (col) => (
        <span className="text-xs text-muted-foreground">
          {col.comment ?? "—"}
        </span>
      ),
    },
  ];

  const constraintDefs: DataTableColumn<PgConstraint>[] = [
    {
      key: "name",
      header: "Constraint",
      render: (c) => <span className="font-mono text-xs">{c.name}</span>,
    },
    {
      key: "type",
      header: "Type",
      render: (c) => <TypeBadge label={c.type} category="other" />,
    },
    {
      key: "columns",
      header: "Columns",
      render: (c) => (
        <span className="font-mono text-xs">
          {c.columns.length > 0 ? c.columns.join(", ") : "—"}
        </span>
      ),
    },
    {
      key: "definition",
      header: "Definition",
      render: (c) => (
        <span className="font-mono text-xs text-muted-foreground">
          {c.definition}
        </span>
      ),
    },
  ];

  const indexDefs: DataTableColumn<PgIndex>[] = [
    {
      key: "name",
      header: "Index",
      render: (idx) => <span className="font-mono text-xs">{idx.name}</span>,
    },
    {
      key: "method",
      header: "Method",
      render: (idx) => <TypeBadge label={idx.method} category="other" />,
    },
    {
      key: "columns",
      header: "Columns",
      render: (idx) => (
        <span className="font-mono text-xs">{idx.columns.join(", ")}</span>
      ),
    },
    {
      key: "flags",
      header: "Flags",
      render: (idx) => (
        <span className="font-mono text-xs text-muted-foreground">
          {[
            idx.isPrimary ? "PRIMARY" : "",
            idx.isUnique ? "UNIQUE" : "",
            idx.predicate ? `WHERE ${idx.predicate}` : "",
          ]
            .filter(Boolean)
            .join(" · ") || "—"}
        </span>
      ),
    },
    {
      key: "size",
      header: "Size",
      align: "right",
      render: (idx) => (
        <span className="font-mono text-xs">{formatBytes(idx.sizeBytes)}</span>
      ),
    },
  ];

  const triggerDefs: DataTableColumn<PgTrigger>[] = [
    {
      key: "name",
      header: "Trigger",
      render: (t) => <span className="font-mono text-xs">{t.name}</span>,
    },
    {
      key: "timing",
      header: "Timing",
      render: (t) => <TypeBadge label={t.timing} category="other" />,
    },
    {
      key: "events",
      header: "Events",
      render: (t) => (
        <span className="font-mono text-xs">{t.events.join(", ")}</span>
      ),
    },
    {
      key: "fn",
      header: "Function",
      render: (t) => (
        <span className="font-mono text-xs text-muted-foreground">
          {t.functionName}()
        </span>
      ),
    },
  ];

  const policyDefs: DataTableColumn<PgPolicy>[] = [
    {
      key: "name",
      header: "Policy",
      render: (p) => <span className="font-mono text-xs">{p.name}</span>,
    },
    {
      key: "cmd",
      header: "Command",
      render: (p) => <TypeBadge label={p.command} category="other" />,
    },
    {
      key: "permissive",
      header: "Mode",
      render: (p) => (
        <span className="font-mono text-xs text-muted-foreground">
          {p.permissive ? "PERMISSIVE" : "RESTRICTIVE"}
        </span>
      ),
    },
    {
      key: "roles",
      header: "Roles",
      render: (p) => (
        <span className="font-mono text-xs">{p.roles.join(", ")}</span>
      ),
    },
  ];

  const renderRelationList = (
    title: string,
    list: PgRelation[],
    direction: "out" | "in"
  ) => (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-foreground">{title}</h3>
      {list.length === 0 ? (
        <p className="text-xs text-muted-foreground">None</p>
      ) : (
        <div className="divide-y divide-border rounded-[6px] border border-border bg-surface">
          {list.map((rel) => {
            const targetId =
              direction === "out"
                ? `${rel.toSchema}.${rel.toTable}`
                : `${rel.fromSchema}.${rel.fromTable}`;
            return (
              <div
                key={rel.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 font-mono text-xs"
              >
                <div>
                  <span className="text-muted-foreground">
                    {rel.constraintName}:{" "}
                  </span>
                  <span>({rel.fromColumns.join(", ")}) → </span>
                  <button
                    type="button"
                    onClick={() =>
                      onSelect({ kind: "table", tableId: targetId })
                    }
                    className="cursor-pointer text-accent underline-offset-4 hover:underline"
                  >
                    {targetId}
                  </button>
                  <span> ({rel.toColumns.join(", ")})</span>
                </div>
                <span className="text-[11px] text-muted-foreground">
                  ON UPDATE {rel.onUpdate ?? "NO ACTION"} · ON DELETE{" "}
                  {rel.onDelete ?? "NO ACTION"}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSelect({ kind: "overview" })}
            className="cursor-pointer text-xs text-muted-foreground hover:text-foreground"
          >
            Overview
          </button>
          <span className="text-xs text-muted-foreground">/</span>
          <h2 className="font-mono text-base font-semibold text-foreground">
            {selectedTable.schema}.{selectedTable.name}
          </h2>
          <CopyIdentButton value={selectedId} />
          <TypeBadge label={selectedTable.kind} category="other" />
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums text-muted-foreground">
          <span>~{formatCount(selectedTable.rowEstimate)} rows</span>
          <span>
            table {formatBytes(selectedTable.tableBytes)} · idx{" "}
            {formatBytes(selectedTable.indexBytes)}
          </span>
          <span>RLS: {selectedTable.rlsEnabled ? "on" : "off"}</span>
        </div>
      </div>

      {selectedTable.comment ? (
        <p className="rounded-[4px] border border-border bg-surface px-3 py-2 text-xs text-muted-foreground">
          {selectedTable.comment}
        </p>
      ) : null}

      <Tabs defaultValue="columns">
        <TabsList>
          <TabsTrigger value="columns">
            Columns ({selectedTable.columns.length})
          </TabsTrigger>
          <TabsTrigger value="constraints">
            Constraints ({selectedTable.constraints.length})
          </TabsTrigger>
          <TabsTrigger value="indexes">
            Indexes ({selectedTable.indexes.length})
          </TabsTrigger>
          <TabsTrigger value="relations">
            Relations ({outgoingRelations.length + incomingRelations.length})
          </TabsTrigger>
          <TabsTrigger value="security">
            Triggers & RLS ({selectedTable.triggers.length + selectedTable.policies.length})
          </TabsTrigger>
          <TabsTrigger value="ddl">DDL</TabsTrigger>
          <TabsTrigger value="erd">ERD</TabsTrigger>
        </TabsList>

        <TabsContent value="columns" className="mt-3 space-y-3">
          <DataTable
            columns={columnDefs}
            rows={pagedColumns}
            getRowKey={(c) => c.name}
            emptyTitle="No columns"
            emptyDescription="No visible columns were returned for this object."
          />
          {colPages > 1 ? (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-mono tabular-nums">
                Page {colPage + 1} of {colPages}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={colPage === 0}
                  onClick={() => setColPage((p) => Math.max(0, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={colPage + 1 >= colPages}
                  onClick={() => setColPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="constraints" className="mt-3">
          <DataTable
            columns={constraintDefs}
            rows={selectedTable.constraints}
            getRowKey={(c) => c.name}
            emptyTitle="No constraints"
            emptyDescription="No table constraints were found."
          />
        </TabsContent>

        <TabsContent value="indexes" className="mt-3">
          <DataTable
            columns={indexDefs}
            rows={selectedTable.indexes}
            getRowKey={(i) => i.name}
            emptyTitle="No indexes"
            emptyDescription="No indexes were found on this relation."
          />
        </TabsContent>

        <TabsContent value="relations" className="mt-3 space-y-4">
          {outgoingRelations.length === 0 && incomingRelations.length === 0 ? (
            <EmptyState
              title="No foreign key relations"
              description="This table has no outgoing or incoming foreign key constraints."
            />
          ) : (
            <>
              {renderRelationList("Outgoing foreign keys", outgoingRelations, "out")}
              {renderRelationList("Incoming foreign keys", incomingRelations, "in")}
            </>
          )}
        </TabsContent>

        <TabsContent value="security" className="mt-3 space-y-5">
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-foreground">
              Triggers ({selectedTable.triggers.length})
            </h3>
            <DataTable
              columns={triggerDefs}
              rows={selectedTable.triggers}
              getRowKey={(t) => t.name}
              emptyTitle="No triggers"
              emptyDescription="No user-defined triggers on this table."
            />
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-foreground">
              Row-level security policies ({selectedTable.policies.length})
            </h3>
            <DataTable
              columns={policyDefs}
              rows={selectedTable.policies}
              getRowKey={(p) => p.name}
              emptyTitle="No RLS policies"
              emptyDescription={
                selectedTable.rlsEnabled
                  ? "RLS is enabled, but no policies were returned."
                  : "Row-level security is not enabled on this table."
              }
            />
          </section>
        </TabsContent>

        <TabsContent value="ddl" className="mt-3">
          <CodeBlock
            language="sql"
            code={generateCreateTableDdl(selectedTable)}
          />
        </TabsContent>

        <TabsContent value="erd" className="mt-3">
          <PgErdView
            snapshot={snapshot}
            selectedTableId={selectedId}
            onSelectTable={(tableId) => onSelect({ kind: "table", tableId })}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { Download, PanelLeft, Search } from "lucide-react";
import {
  EmptyState,
  EngineBadge,
  ErrorState,
} from "@/components/layout";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ExportDialog } from "@/features/export/components/export-dialog";
import { InspectorCommandPalette } from "@/features/inspector/components/inspector-command-palette";
import { useEphemeralConnection } from "@/features/inspector/hooks/use-ephemeral-connection";
import { MongoDetailView } from "@/features/inspector/mongo/components/mongo-detail-view";
import { MongoSidebarTree } from "@/features/inspector/mongo/components/mongo-sidebar-tree";
import { PgDetailView } from "@/features/inspector/postgres/components/pg-detail-view";
import {
  PgSidebarTree,
  type PgSelection,
} from "@/features/inspector/postgres/components/pg-sidebar-tree";
import { formatDurationMs } from "@/lib/format";
import { cn } from "@/lib/utils";

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function InspectorWorkspace() {
  const conn = useEphemeralConnection();
  const [uriInput, setUriInput] = React.useState("");
  const [showCountdown, setShowCountdown] = React.useState(true);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [mobileTreeOpen, setMobileTreeOpen] = React.useState(false);

  const [pgSelection, setPgSelection] = React.useState<PgSelection>({
    kind: "overview",
  });
  const [selectedMongoCollection, setSelectedMongoCollection] = React.useState<
    string | null
  >(null);

  const handleSubmit = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const raw = uriInput;
      // Clear controlled input immediately so the URI never lingers in DOM state.
      setUriInput("");
      const ok = await conn.connect(raw);
      if (ok) {
        setPgSelection({ kind: "overview" });
        setSelectedMongoCollection(null);
      }
    },
    [conn, uriInput]
  );

  const handleSelectMongoCollection = React.useCallback(
    (collectionName: string) => {
      setSelectedMongoCollection(collectionName);
      if (!conn.mongoSnapshot) return;
      const key = `${conn.mongoSnapshot.database}.${collectionName}`;
      if (!Object.prototype.hasOwnProperty.call(conn.mongoCollectionSchemas, key)) {
        void conn.loadMongoCollectionSchema(
          conn.mongoSnapshot.database,
          collectionName,
          200
        );
      }
    },
    [conn]
  );

  const activeMongoSchema =
    conn.mongoSnapshot && selectedMongoCollection
      ? ((Object.getOwnPropertyDescriptor(
          conn.mongoCollectionSchemas,
          `${conn.mongoSnapshot.database}.${selectedMongoCollection}`
        )?.value as
          | (typeof conn.mongoCollectionSchemas)[string]
          | undefined) ?? null)
      : null;

  const warnings =
    conn.pgSnapshot?.warnings ?? conn.mongoSnapshot?.warnings ?? [];

  return (
    <div className="flex min-h-[calc(100vh-3rem)] flex-col">
      {/* Top strip: engine switch, masked connection input, status */}
      <section
        aria-label="Database connection"
        className="border-b border-border bg-surface px-4 py-3"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Segmented control: PG / MDB */}
          <div
            role="group"
            aria-label="Database engine"
            className="inline-flex rounded-[4px] border border-border bg-background p-0.5"
          >
            <button
              type="button"
              aria-pressed={conn.engine === "postgres"}
              onClick={() => {
                setUriInput("");
                conn.setEngine("postgres");
              }}
              className={cn(
                "cursor-pointer rounded-[3px] px-2.5 py-1 font-mono text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                conn.engine === "postgres"
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              PG
            </button>
            <button
              type="button"
              aria-pressed={conn.engine === "mongo"}
              onClick={() => {
                setUriInput("");
                conn.setEngine("mongo");
              }}
              className={cn(
                "cursor-pointer rounded-[3px] px-2.5 py-1 font-mono text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                conn.engine === "mongo"
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              MDB
            </button>
          </div>

          {!conn.summary ? (
            <form
              onSubmit={handleSubmit}
              className="flex min-w-[260px] flex-1 items-center gap-2"
              noValidate
            >
              <PasswordInput
                autoComplete="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                aria-label="Database connection URI"
                showLabel="Show connection URI"
                hideLabel="Hide connection URI"
                placeholder={
                  conn.engine === "postgres"
                    ? "postgresql://readonly_user:…@ep-….neon.tech/dbname?sslmode=require"
                    : "mongodb+srv://readonly_user:…@cluster.mongodb.net/dbname"
                }
                disabled={conn.isConnecting}
                value={uriInput}
                onChange={(e) => setUriInput(e.target.value)}
                className="font-mono text-xs"
              />
              <Button
                type="submit"
                size="sm"
                disabled={conn.isConnecting || uriInput.trim().length === 0}
              >
                {conn.isConnecting ? "Inspecting..." : "Inspect"}
              </Button>
            </form>
          ) : (
            <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                <Sheet open={mobileTreeOpen} onOpenChange={setMobileTreeOpen}>
                  <SheetTrigger
                    render={
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        aria-label="Open schema sidebar"
                        className="md:hidden"
                      />
                    }
                  >
                    <PanelLeft className="size-3.5" aria-hidden="true" />
                  </SheetTrigger>
                  <SheetContent side="left" className="w-72 p-0">
                    <SheetHeader className="border-b border-border px-4 py-3">
                      <SheetTitle className="font-mono text-xs">
                        {conn.summary.database}
                      </SheetTitle>
                    </SheetHeader>
                    <div
                      onClick={() => setMobileTreeOpen(false)}
                      className="h-[calc(100%-3rem)]"
                    >
                      {conn.pgSnapshot ? (
                        <PgSidebarTree
                          snapshot={conn.pgSnapshot}
                          selection={pgSelection}
                          onSelect={setPgSelection}
                        />
                      ) : conn.mongoSnapshot ? (
                        <MongoSidebarTree
                          snapshot={conn.mongoSnapshot}
                          selectedCollection={selectedMongoCollection}
                          onSelectCollection={handleSelectMongoCollection}
                          onSwitchDatabase={(dbName) => {
                            setSelectedMongoCollection(null);
                            void conn.switchMongoDatabase(dbName);
                          }}
                          isBusy={conn.isConnecting}
                        />
                      ) : null}
                    </div>
                  </SheetContent>
                </Sheet>

                <EngineBadge engine={conn.summary.engine} />
                <span className="text-foreground">{conn.summary.maskedHost}</span>
                <span className="text-muted-foreground">/</span>
                <span className="font-medium text-foreground">
                  {conn.summary.database}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  ({formatDurationMs(conn.summary.durationMs)})
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setExportOpen(true)}
                >
                  <Download className="size-3" aria-hidden="true" />
                  <span>Export</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setPaletteOpen(true)}
                >
                  <Search className="size-3" aria-hidden="true" />
                  <span>Search</span>
                  <kbd className="ml-1 font-mono text-[10px] text-muted-foreground">
                    ⌘K
                  </kbd>
                </Button>

                <button
                  type="button"
                  onClick={() => setShowCountdown((prev) => !prev)}
                  title="Toggle idle clear countdown"
                  className="cursor-pointer rounded-[4px] border border-border px-2 py-1 font-mono text-[11px] tabular-nums text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  {showCountdown
                    ? `Clears in ${formatCountdown(conn.idleSecondsRemaining)}`
                    : "Auto-clear on"}
                </button>

                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    setUriInput("");
                    conn.clearAll();
                  }}
                >
                  Clear session
                </Button>
              </div>
            </div>
          )}
        </div>

        <p className="mt-2 text-xs text-muted-foreground">
          Use a read-only database user. This tool only reads metadata, but it
          cannot verify your credentials&apos; permissions.{" "}
          <Link
            href="/read-only-setup"
            className="text-accent underline-offset-4 hover:underline focus-visible:rounded-[4px] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            Read-only setup guide
          </Link>
        </p>
      </section>

      {/* Main two-column workspace: left sidebar tree + main tabbed pane */}
      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="Schema navigation"
          className="hidden w-64 shrink-0 border-r border-border bg-surface md:block"
        >
          {conn.pgSnapshot ? (
            <PgSidebarTree
              snapshot={conn.pgSnapshot}
              selection={pgSelection}
              onSelect={setPgSelection}
            />
          ) : conn.mongoSnapshot ? (
            <MongoSidebarTree
              snapshot={conn.mongoSnapshot}
              selectedCollection={selectedMongoCollection}
              onSelectCollection={handleSelectMongoCollection}
              onSwitchDatabase={(dbName) => {
                setSelectedMongoCollection(null);
                void conn.switchMongoDatabase(dbName);
              }}
              isBusy={conn.isConnecting}
            />
          ) : (
            <div className="p-4 text-xs text-muted-foreground">
              Connect to a database to browse its schemas, tables, or
              collections.
            </div>
          )}
        </aside>

        <div className="min-w-0 flex-1 space-y-4 p-4 md:p-6">
          {conn.clearedReason ? (
            <div
              role="status"
              className="rounded-[4px] border border-border bg-surface px-3 py-2 text-xs text-muted-foreground"
            >
              {conn.clearedReason}
            </div>
          ) : null}

          {conn.error ? (
            <ErrorState
              title={`${conn.error.title} (${conn.error.code})`}
              message={conn.error.guidance}
            />
          ) : null}

          {warnings.length > 0 ? (
            <div
              role="status"
              className="rounded-[4px] border border-warning/40 bg-surface px-3 py-2 text-xs text-warning"
            >
              {warnings.join(" ")}
            </div>
          ) : null}

          {conn.isConnecting ? (
            <div className="space-y-3 rounded-[6px] border border-border bg-surface p-4">
              <p className="font-mono text-xs text-muted-foreground">
                Connecting read-only and reading catalog metadata...
              </p>
              <div className="space-y-2">
                <Skeleton className="h-5 w-1/3 rounded-[4px]" />
                <Skeleton className="h-8 w-full rounded-[4px]" />
                <Skeleton className="h-8 w-full rounded-[4px]" />
                <Skeleton className="h-8 w-5/6 rounded-[4px]" />
              </div>
            </div>
          ) : conn.pgSnapshot ? (
            <PgDetailView
              snapshot={conn.pgSnapshot}
              selection={pgSelection}
              onSelect={setPgSelection}
            />
          ) : conn.mongoSnapshot ? (
            <MongoDetailView
              snapshot={conn.mongoSnapshot}
              selectedCollectionName={selectedMongoCollection}
              collectionSchema={activeMongoSchema}
              isLoadingSchema={conn.isLoadingCollectionSchema}
              onLoadSchema={(collection, sampleSize) => {
                if (!conn.mongoSnapshot) return;
                void conn.loadMongoCollectionSchema(
                  conn.mongoSnapshot.database,
                  collection,
                  sampleSize
                );
              }}
              onSelectCollection={handleSelectMongoCollection}
            />
          ) : !conn.error ? (
            <div className="space-y-4">
              <EmptyState
                title="Ready to inspect a database"
                description="Paste a read-only PostgreSQL (Neon) or MongoDB connection URI above. Credentials live in memory for this session only and are never stored."
              />

              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-[6px] border border-border bg-surface p-4">
                  <div className="flex items-center gap-2">
                    <EngineBadge engine="postgres" />
                    <h3 className="text-xs font-semibold text-foreground">
                      PostgreSQL introspection
                    </h3>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Schemas, tables, views, materialized views, columns, PK/FK/CHECK
                    constraints, indexes, triggers, RLS policies, ERD graph, and SQL
                    DDL / Drizzle / Prisma / TypeScript exports.
                  </p>
                </div>

                <div className="rounded-[6px] border border-border bg-surface p-4">
                  <div className="flex items-center gap-2">
                    <EngineBadge engine="mongo" />
                    <h3 className="text-xs font-semibold text-foreground">
                      MongoDB introspection
                    </h3>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Databases, collections, validators, indexes, estimated document
                    counts, on-demand $sample field inference (types &amp; presence
                    only), and TypeScript / Mongoose exports.
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <InspectorCommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        pgSnapshot={conn.pgSnapshot}
        mongoSnapshot={conn.mongoSnapshot}
        mongoCollectionSchemas={conn.mongoCollectionSchemas}
        onSelectPgTable={(tableId) =>
          setPgSelection({ kind: "table", tableId })
        }
        onSelectMongoCollection={handleSelectMongoCollection}
      />

      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        pgSnapshot={conn.pgSnapshot}
        mongoSnapshot={conn.mongoSnapshot}
        activeMongoSchema={activeMongoSchema}
      />
    </div>
  );
}

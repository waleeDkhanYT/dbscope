"use client";

import * as React from "react";
import { Download } from "lucide-react";
import { CodeBlock } from "@/components/layout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  exportMongoJson,
  exportMongoMarkdown,
  exportMongoMongoose,
  exportMongoTypeScript,
  exportPgDrizzle,
  exportPgJson,
  exportPgMarkdown,
  exportPgPrisma,
  exportPgSqlDdl,
  exportPgTypeScript,
} from "@/features/export";
import { reportClientActivity } from "@/features/inspector/report-activity";
import type {
  MongoCollectionSchema,
  MongoSnapshot,
} from "@/features/inspector/mongo/types";
import type { PgSnapshot } from "@/features/inspector/postgres/types";

type PgExportFormat =
  | "json"
  | "markdown"
  | "sql"
  | "drizzle"
  | "prisma"
  | "typescript";

type MongoExportFormat = "json" | "markdown" | "typescript" | "mongoose";

const PREVIEW_CHAR_LIMIT = 100_000;

const PG_FORMATS: ReadonlyArray<{
  id: PgExportFormat;
  label: string;
  ext: string;
  lang: string;
}> = [
  { id: "sql", label: "SQL DDL", ext: "sql", lang: "sql" },
  { id: "drizzle", label: "Drizzle (pg-core)", ext: "ts", lang: "typescript" },
  { id: "prisma", label: "Prisma schema", ext: "prisma", lang: "prisma" },
  { id: "typescript", label: "TypeScript", ext: "ts", lang: "typescript" },
  { id: "markdown", label: "Markdown + ERD", ext: "md", lang: "markdown" },
  { id: "json", label: "JSON snapshot", ext: "json", lang: "json" },
];

const MONGO_FORMATS: ReadonlyArray<{
  id: MongoExportFormat;
  label: string;
  ext: string;
  lang: string;
}> = [
  { id: "typescript", label: "TypeScript", ext: "ts", lang: "typescript" },
  { id: "mongoose", label: "Mongoose schema", ext: "ts", lang: "typescript" },
  { id: "markdown", label: "Markdown", ext: "md", lang: "markdown" },
  { id: "json", label: "JSON snapshot", ext: "json", lang: "json" },
];

export function ExportDialog({
  open,
  onOpenChange,
  pgSnapshot,
  mongoSnapshot,
  activeMongoSchema,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pgSnapshot: PgSnapshot | null;
  mongoSnapshot: MongoSnapshot | null;
  activeMongoSchema: MongoCollectionSchema | null;
}) {
  const [pgFormat, setPgFormat] = React.useState<PgExportFormat>("sql");
  const [mongoFormat, setMongoFormat] =
    React.useState<MongoExportFormat>("typescript");
  const [generated, setGenerated] = React.useState<{
    key: string;
    text: string;
  }>({ key: "", text: "" });

  const targetKey = pgSnapshot
    ? `pg:${pgFormat}:${pgSnapshot.database}:${pgSnapshot.durationMs}`
    : mongoSnapshot
      ? `mongo:${mongoFormat}:${mongoSnapshot.database}:${activeMongoSchema?.collection ?? ""}:${mongoSnapshot.durationMs}`
      : "";

  const isGenerating = open && targetKey !== "" && generated.key !== targetKey;
  const output = generated.key === targetKey ? generated.text : "";

  React.useEffect(() => {
    if (!open || !targetKey) return;
    let cancelled = false;

    // Yield to the main thread before running synchronous serialization for large snapshots.
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      let text = "";
      if (pgSnapshot) {
        switch (pgFormat) {
          case "json":
            text = exportPgJson(pgSnapshot);
            break;
          case "markdown":
            text = exportPgMarkdown(pgSnapshot);
            break;
          case "sql":
            text = exportPgSqlDdl(pgSnapshot);
            break;
          case "drizzle":
            text = exportPgDrizzle(pgSnapshot);
            break;
          case "prisma":
            text = exportPgPrisma(pgSnapshot);
            break;
          case "typescript":
            text = exportPgTypeScript(pgSnapshot);
            break;
        }
      } else if (mongoSnapshot) {
        switch (mongoFormat) {
          case "json":
            text = exportMongoJson(mongoSnapshot, activeMongoSchema);
            break;
          case "markdown":
            text = exportMongoMarkdown(mongoSnapshot, activeMongoSchema);
            break;
          case "typescript":
            text = activeMongoSchema
              ? exportMongoTypeScript(activeMongoSchema)
              : "// Select and sample a MongoDB collection first to export TypeScript interfaces.";
            break;
          case "mongoose":
            text = activeMongoSchema
              ? exportMongoMongoose(activeMongoSchema)
              : "// Select and sample a MongoDB collection first to export a Mongoose schema.";
            break;
        }
      }
      if (!cancelled) {
        setGenerated({ key: targetKey, text });
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activeMongoSchema,
    mongoFormat,
    mongoSnapshot,
    open,
    pgFormat,
    pgSnapshot,
    targetKey,
  ]);

  const activeMeta = pgSnapshot
    ? (PG_FORMATS.find((f) => f.id === pgFormat) ?? PG_FORMATS[0]!)
    : (MONGO_FORMATS.find((f) => f.id === mongoFormat) ?? MONGO_FORMATS[0]!);

  const previewText =
    output.length > PREVIEW_CHAR_LIMIT
      ? `${output.slice(0, PREVIEW_CHAR_LIMIT)}\n\n/* Preview truncated; download for full output (${output.length.toLocaleString()} chars). */`
      : output;

  const handleDownload = React.useCallback(() => {
    const dbName = pgSnapshot?.database ?? mongoSnapshot?.database ?? "dbscope";
    const filename = `${dbName}-schema.${activeMeta.ext}`;
    const blob = new Blob([output], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    reportClientActivity({
      event: "inspector.export.downloaded",
      engine: pgSnapshot ? "postgres" : "mongo",
      format: activeMeta.id,
      reason: "export_download",
    });
  }, [activeMeta.ext, activeMeta.id, mongoSnapshot?.database, output, pgSnapshot]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Export schema</DialogTitle>
          <DialogDescription>
            Generated locally in your browser from the current snapshot.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {pgSnapshot
              ? PG_FORMATS.map((fmt) => (
                  <Button
                    key={fmt.id}
                    type="button"
                    size="xs"
                    variant={pgFormat === fmt.id ? "default" : "outline"}
                    onClick={() => setPgFormat(fmt.id)}
                  >
                    {fmt.label}
                  </Button>
                ))
              : MONGO_FORMATS.map((fmt) => (
                  <Button
                    key={fmt.id}
                    type="button"
                    size="xs"
                    variant={mongoFormat === fmt.id ? "default" : "outline"}
                    onClick={() => setMongoFormat(fmt.id)}
                  >
                    {fmt.label}
                  </Button>
                ))}
          </div>

          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={isGenerating || output.length === 0}
            onClick={handleDownload}
          >
            <Download className="size-3.5" aria-hidden="true" />
            <span>Download .{activeMeta.ext}</span>
          </Button>
        </div>

        <div className="max-h-[420px] overflow-y-auto">
          {isGenerating ? (
            <div className="rounded-[6px] border border-border bg-muted/30 p-6 text-center text-xs text-muted-foreground">
              Generating export...
            </div>
          ) : (
            <CodeBlock language={activeMeta.lang} code={previewText} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

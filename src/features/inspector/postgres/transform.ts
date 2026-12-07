import {
  pgSnapshotSchema,
  type PgColumn,
  type PgConstraint,
  type PgDomain,
  type PgEnum,
  type PgExtension,
  type PgIndex,
  type PgPolicy,
  type PgRelation,
  type PgSchemaInfo,
  type PgSequence,
  type PgSnapshot,
  type PgTable,
  type PgTrigger,
} from "./types";

export const MAX_PG_TABLES = 500;
export const MAX_PG_COLUMNS = 5000;

export interface RawSchemaRow {
  name: string;
  comment: string | null;
}

export interface RawTableRow {
  schema_name: string;
  table_name: string;
  kind: "table" | "view" | "materialized_view" | "partitioned_table";
  comment: string | null;
  row_estimate: string | number;
  table_bytes: string | number;
  index_bytes: string | number;
  total_bytes: string | number;
  rls_enabled: boolean;
}

export interface RawColumnRow {
  schema_name: string;
  table_name: string;
  column_name: string;
  ordinal: number;
  data_type: string;
  nullable: boolean;
  default_value: string | null;
  identity: "always" | "by_default" | null;
  generated: "stored" | null;
  collation: string | null;
  comment: string | null;
}

export interface RawConstraintRow {
  schema_name: string;
  table_name: string;
  constraint_name: string;
  constraint_type:
    | "PRIMARY KEY"
    | "FOREIGN KEY"
    | "UNIQUE"
    | "CHECK"
    | "EXCLUSION";
  definition: string;
  columns: string[] | null;
  foreign_schema_name: string | null;
  foreign_table_name: string | null;
  foreign_columns: string[] | null;
  on_update: string | null;
  on_delete: string | null;
}

export interface RawIndexRow {
  schema_name: string;
  table_name: string;
  index_name: string;
  method: string;
  is_unique: boolean;
  is_primary: boolean;
  predicate: string | null;
  size_bytes: string | number;
  columns: string[] | null;
}

export interface RawEnumRow {
  schema_name: string;
  enum_name: string;
  values: string[];
}

export interface RawDomainRow {
  schema_name: string;
  domain_name: string;
  data_type: string;
  nullable: boolean;
  default_value: string | null;
}

export interface RawExtensionRow {
  schema_name: string;
  name: string;
  version: string;
}

export interface RawSequenceRow {
  schema_name: string;
  sequence_name: string;
  data_type: string;
  owned_by_table: string | null;
  owned_by_column: string | null;
}

export interface RawTriggerRow {
  schema_name: string;
  table_name: string;
  trigger_name: string;
  tgtype: number;
  function_name: string;
}

export interface RawPolicyRow {
  schema_name: string;
  table_name: string;
  policy_name: string;
  command: string;
  permissive: boolean;
  roles: string[] | null;
}

export interface RawPgCatalogData {
  schemas: RawSchemaRow[];
  tables: RawTableRow[];
  columns: RawColumnRow[];
  constraints: RawConstraintRow[];
  indexes: RawIndexRow[];
  enums: RawEnumRow[];
  domains: RawDomainRow[];
  extensions: RawExtensionRow[];
  sequences: RawSequenceRow[];
  triggers: RawTriggerRow[];
  policies: RawPolicyRow[];
}

function toNonNegativeNumber(val: string | number): number {
  const num = typeof val === "number" ? val : Number(val);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function normalizePgArray(val: string[] | string | null | undefined): string[] {
  if (Array.isArray(val)) return val;
  if (typeof val !== "string" || val === "{}" || val.length < 2) return [];
  if (val.startsWith("{") && val.endsWith("}")) {
    return val
      .slice(1, -1)
      .split(",")
      .map((s) => s.replace(/^"(.*)"$/, "$1"))
      .filter(Boolean);
  }
  return [];
}

export function decodeFkAction(code: string | null): string | null {
  switch (code) {
    case "a":
      return "NO ACTION";
    case "r":
      return "RESTRICT";
    case "c":
      return "CASCADE";
    case "n":
      return "SET NULL";
    case "d":
      return "SET DEFAULT";
    default:
      return null;
  }
}

export function decodeTriggerTiming(tgtype: number): string {
  if ((tgtype & 2) !== 0) return "BEFORE";
  if ((tgtype & 64) !== 0) return "INSTEAD OF";
  return "AFTER";
}

export function decodeTriggerEvents(tgtype: number): string[] {
  const events: string[] = [];
  if ((tgtype & 4) !== 0) events.push("INSERT");
  if ((tgtype & 8) !== 0) events.push("DELETE");
  if ((tgtype & 16) !== 0) events.push("UPDATE");
  if ((tgtype & 32) !== 0) events.push("TRUNCATE");
  return events;
}

export function decodePolicyCommand(cmd: string): string {
  switch (cmd) {
    case "*":
      return "ALL";
    case "r":
      return "SELECT";
    case "a":
      return "INSERT";
    case "w":
      return "UPDATE";
    case "d":
      return "DELETE";
    default:
      return cmd;
  }
}

export function deriveRelations(tables: ReadonlyArray<PgTable>): PgRelation[] {
  const relations: PgRelation[] = [];
  for (const table of tables) {
    for (const constraint of table.constraints) {
      if (
        constraint.type === "FOREIGN KEY" &&
        constraint.foreignTableSchema &&
        constraint.foreignTableName
      ) {
        relations.push({
          id: `${table.schema}.${table.name}.${constraint.name}`,
          constraintName: constraint.name,
          fromSchema: table.schema,
          fromTable: table.name,
          fromColumns: constraint.columns,
          toSchema: constraint.foreignTableSchema,
          toTable: constraint.foreignTableName,
          toColumns: constraint.foreignColumns,
          onUpdate: constraint.onUpdate,
          onDelete: constraint.onDelete,
        });
      }
    }
  }
  return relations;
}

function tableKey(schema: string, table: string): string {
  return `${schema}.${table}`;
}

function getOrCreateList<T>(map: Map<string, T[]>, key: string): T[] {
  const existing = map.get(key);
  if (existing) return existing;
  const created: T[] = [];
  map.set(key, created);
  return created;
}

export function buildPgSnapshot(
  raw: RawPgCatalogData,
  meta: {
    database: string;
    warnings: string[];
    durationMs: number;
  }
): PgSnapshot {
  const warnings = [...meta.warnings];
  const tablesTruncated = raw.tables.length > MAX_PG_TABLES;
  const columnsTruncated = raw.columns.length > MAX_PG_COLUMNS;
  const truncated = tablesTruncated || columnsTruncated;

  if (tablesTruncated) {
    warnings.push(`Table list truncated at ${MAX_PG_TABLES} tables.`);
  }
  if (columnsTruncated) {
    warnings.push(`Column list truncated at ${MAX_PG_COLUMNS} columns.`);
  }

  const cappedTables = raw.tables.slice(0, MAX_PG_TABLES);
  const cappedColumns = raw.columns.slice(0, MAX_PG_COLUMNS);

  const columnsByTable = new Map<string, PgColumn[]>();
  for (const row of cappedColumns) {
    getOrCreateList(
      columnsByTable,
      tableKey(row.schema_name, row.table_name)
    ).push({
      name: row.column_name,
      ordinal: row.ordinal,
      dataType: row.data_type,
      nullable: row.nullable,
      defaultValue: row.default_value,
      identity: row.identity,
      generated: row.generated,
      collation: row.collation,
      comment: row.comment,
    });
  }

  const constraintsByTable = new Map<string, PgConstraint[]>();
  for (const row of raw.constraints) {
    getOrCreateList(
      constraintsByTable,
      tableKey(row.schema_name, row.table_name)
    ).push({
      name: row.constraint_name,
      type: row.constraint_type,
      columns: normalizePgArray(row.columns),
      definition: row.definition,
      foreignTableSchema: row.foreign_schema_name,
      foreignTableName: row.foreign_table_name,
      foreignColumns: normalizePgArray(row.foreign_columns),
      onUpdate:
        row.constraint_type === "FOREIGN KEY"
          ? decodeFkAction(row.on_update)
          : null,
      onDelete:
        row.constraint_type === "FOREIGN KEY"
          ? decodeFkAction(row.on_delete)
          : null,
    });
  }

  const indexesByTable = new Map<string, PgIndex[]>();
  for (const row of raw.indexes) {
    getOrCreateList(
      indexesByTable,
      tableKey(row.schema_name, row.table_name)
    ).push({
      name: row.index_name,
      method: row.method,
      columns: normalizePgArray(row.columns),
      isUnique: row.is_unique,
      isPrimary: row.is_primary,
      predicate: row.predicate,
      sizeBytes: toNonNegativeNumber(row.size_bytes),
    });
  }

  const triggersByTable = new Map<string, PgTrigger[]>();
  for (const row of raw.triggers) {
    getOrCreateList(
      triggersByTable,
      tableKey(row.schema_name, row.table_name)
    ).push({
      name: row.trigger_name,
      timing: decodeTriggerTiming(row.tgtype),
      events: decodeTriggerEvents(row.tgtype),
      functionName: row.function_name,
    });
  }

  const policiesByTable = new Map<string, PgPolicy[]>();
  for (const row of raw.policies) {
    getOrCreateList(
      policiesByTable,
      tableKey(row.schema_name, row.table_name)
    ).push({
      name: row.policy_name,
      command: decodePolicyCommand(row.command),
      permissive: row.permissive,
      roles: normalizePgArray(row.roles),
    });
  }

  const tables: PgTable[] = cappedTables.map((row) => {
    const key = tableKey(row.schema_name, row.table_name);
    return {
      schema: row.schema_name,
      name: row.table_name,
      kind: row.kind,
      comment: row.comment,
      rowEstimate: toNonNegativeNumber(row.row_estimate),
      tableBytes: toNonNegativeNumber(row.table_bytes),
      indexBytes: toNonNegativeNumber(row.index_bytes),
      totalBytes: toNonNegativeNumber(row.total_bytes),
      rlsEnabled: row.rls_enabled,
      columns: columnsByTable.get(key) ?? [],
      constraints: constraintsByTable.get(key) ?? [],
      indexes: indexesByTable.get(key) ?? [],
      triggers: triggersByTable.get(key) ?? [],
      policies: policiesByTable.get(key) ?? [],
    };
  });

  const schemas: PgSchemaInfo[] = raw.schemas.map((s) => ({
    name: s.name,
    comment: s.comment,
  }));

  const enums: PgEnum[] = raw.enums.map((e) => ({
    schema: e.schema_name,
    name: e.enum_name,
    values: normalizePgArray(e.values),
  }));

  const domains: PgDomain[] = raw.domains.map((d) => ({
    schema: d.schema_name,
    name: d.domain_name,
    dataType: d.data_type,
    nullable: d.nullable,
    defaultValue: d.default_value,
  }));

  const extensions: PgExtension[] = raw.extensions.map((ext) => ({
    schema: ext.schema_name,
    name: ext.name,
    version: ext.version,
  }));

  const sequences: PgSequence[] = raw.sequences.map((seq) => ({
    schema: seq.schema_name,
    name: seq.sequence_name,
    dataType: seq.data_type,
    ownedByTable: seq.owned_by_table,
    ownedByColumn: seq.owned_by_column,
  }));

  const relations = deriveRelations(tables);

  return pgSnapshotSchema.parse({
    engine: "postgres",
    database: meta.database,
    schemas,
    tables,
    relations,
    enums,
    domains,
    extensions,
    sequences,
    caps: {
      maxTables: MAX_PG_TABLES,
      maxColumns: MAX_PG_COLUMNS,
      tableCount: tables.length,
      columnCount: cappedColumns.length,
      truncated,
    },
    warnings,
    durationMs: meta.durationMs,
  });
}

import { z } from "zod";

export const pgColumnSchema = z.object({
  name: z.string(),
  ordinal: z.number().int().positive(),
  dataType: z.string(),
  nullable: z.boolean(),
  defaultValue: z.string().nullable(),
  identity: z.enum(["always", "by_default"]).nullable(),
  generated: z.enum(["stored"]).nullable(),
  collation: z.string().nullable(),
  comment: z.string().nullable(),
});

export const pgConstraintSchema = z.object({
  name: z.string(),
  type: z.enum([
    "PRIMARY KEY",
    "FOREIGN KEY",
    "UNIQUE",
    "CHECK",
    "EXCLUSION",
  ]),
  columns: z.array(z.string()),
  definition: z.string(),
  foreignTableSchema: z.string().nullable(),
  foreignTableName: z.string().nullable(),
  foreignColumns: z.array(z.string()),
  onUpdate: z.string().nullable(),
  onDelete: z.string().nullable(),
});

export const pgIndexSchema = z.object({
  name: z.string(),
  method: z.string(),
  columns: z.array(z.string()),
  isUnique: z.boolean(),
  isPrimary: z.boolean(),
  predicate: z.string().nullable(),
  sizeBytes: z.number().nonnegative(),
});

export const pgTriggerSchema = z.object({
  name: z.string(),
  timing: z.string(),
  events: z.array(z.string()),
  functionName: z.string(),
});

export const pgPolicySchema = z.object({
  name: z.string(),
  command: z.string(),
  permissive: z.boolean(),
  roles: z.array(z.string()),
});

export const pgTableSchema = z.object({
  schema: z.string(),
  name: z.string(),
  kind: z.enum(["table", "view", "materialized_view", "partitioned_table"]),
  comment: z.string().nullable(),
  rowEstimate: z.number().nonnegative(),
  tableBytes: z.number().nonnegative(),
  indexBytes: z.number().nonnegative(),
  totalBytes: z.number().nonnegative(),
  rlsEnabled: z.boolean(),
  columns: z.array(pgColumnSchema),
  constraints: z.array(pgConstraintSchema),
  indexes: z.array(pgIndexSchema),
  triggers: z.array(pgTriggerSchema),
  policies: z.array(pgPolicySchema),
});

export const pgRelationSchema = z.object({
  id: z.string(),
  constraintName: z.string(),
  fromSchema: z.string(),
  fromTable: z.string(),
  fromColumns: z.array(z.string()),
  toSchema: z.string(),
  toTable: z.string(),
  toColumns: z.array(z.string()),
  onUpdate: z.string().nullable(),
  onDelete: z.string().nullable(),
});

export const pgSchemaInfoSchema = z.object({
  name: z.string(),
  comment: z.string().nullable(),
});

export const pgEnumSchema = z.object({
  schema: z.string(),
  name: z.string(),
  values: z.array(z.string()),
});

export const pgDomainSchema = z.object({
  schema: z.string(),
  name: z.string(),
  dataType: z.string(),
  nullable: z.boolean(),
  defaultValue: z.string().nullable(),
});

export const pgExtensionSchema = z.object({
  schema: z.string(),
  name: z.string(),
  version: z.string(),
});

export const pgSequenceSchema = z.object({
  schema: z.string(),
  name: z.string(),
  dataType: z.string(),
  ownedByTable: z.string().nullable(),
  ownedByColumn: z.string().nullable(),
});

export const pgSnapshotSchema = z.object({
  engine: z.literal("postgres"),
  database: z.string(),
  schemas: z.array(pgSchemaInfoSchema),
  tables: z.array(pgTableSchema),
  relations: z.array(pgRelationSchema),
  enums: z.array(pgEnumSchema),
  domains: z.array(pgDomainSchema),
  extensions: z.array(pgExtensionSchema),
  sequences: z.array(pgSequenceSchema),
  caps: z.object({
    maxTables: z.number().int().positive(),
    maxColumns: z.number().int().positive(),
    tableCount: z.number().int().nonnegative(),
    columnCount: z.number().int().nonnegative(),
    truncated: z.boolean(),
  }),
  warnings: z.array(z.string()),
  durationMs: z.number().nonnegative(),
});

export type PgColumn = z.infer<typeof pgColumnSchema>;
export type PgConstraint = z.infer<typeof pgConstraintSchema>;
export type PgIndex = z.infer<typeof pgIndexSchema>;
export type PgTrigger = z.infer<typeof pgTriggerSchema>;
export type PgPolicy = z.infer<typeof pgPolicySchema>;
export type PgTable = z.infer<typeof pgTableSchema>;
export type PgRelation = z.infer<typeof pgRelationSchema>;
export type PgSchemaInfo = z.infer<typeof pgSchemaInfoSchema>;
export type PgEnum = z.infer<typeof pgEnumSchema>;
export type PgDomain = z.infer<typeof pgDomainSchema>;
export type PgExtension = z.infer<typeof pgExtensionSchema>;
export type PgSequence = z.infer<typeof pgSequenceSchema>;
export type PgSnapshot = z.infer<typeof pgSnapshotSchema>;

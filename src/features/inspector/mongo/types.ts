import { z } from "zod";

export const mongoIndexKeySchema = z.object({
  field: z.string(),
  direction: z.string(),
});

export const mongoIndexInfoSchema = z.object({
  name: z.string(),
  keys: z.array(mongoIndexKeySchema),
  unique: z.boolean(),
  sparse: z.boolean(),
  partialFilterKeys: z.array(z.string()),
  expireAfterSeconds: z.number().nullable(),
});

export const mongoCollectionOptionsSchema = z.object({
  validator: z.record(z.string(), z.unknown()).nullable(),
  validationLevel: z.string().nullable(),
  validationAction: z.string().nullable(),
  timeField: z.string().nullable(),
  metaField: z.string().nullable(),
  granularity: z.string().nullable(),
});

export const mongoCollectionInfoSchema = z.object({
  name: z.string(),
  type: z.enum(["collection", "view", "timeseries"]),
  capped: z.boolean(),
  options: mongoCollectionOptionsSchema,
  indexes: z.array(mongoIndexInfoSchema),
  estimatedDocumentCount: z.number().nonnegative().nullable(),
  storageSizeBytes: z.number().nonnegative().nullable(),
  avgObjSizeBytes: z.number().nonnegative().nullable(),
});

export const mongoSnapshotSchema = z.object({
  engine: z.literal("mongo"),
  database: z.string(),
  databases: z.array(z.string()),
  listingRestricted: z.boolean(),
  collections: z.array(mongoCollectionInfoSchema),
  warnings: z.array(z.string()),
  durationMs: z.number().nonnegative(),
});

export const mongoTypeShareSchema = z.object({
  type: z.string(),
  percentage: z.number().min(0).max(100),
});

export const mongoInferredRefSchema = z.object({
  targetCollection: z.string(),
  confidence: z.literal("inferred, unverified"),
});

export const mongoInferredFieldSchema = z.object({
  path: z.string(),
  types: z.array(mongoTypeShareSchema),
  presencePercentage: z.number().min(0).max(100),
  required: z.boolean(),
  arrayElementTypes: z.array(mongoTypeShareSchema),
  inferredReference: mongoInferredRefSchema.optional(),
});

export const mongoCollectionSchemaResponseSchema = z.object({
  database: z.string(),
  collection: z.string(),
  sampled: z.number().int().nonnegative(),
  totalEstimate: z.number().nonnegative().nullable(),
  truncated: z.boolean(),
  maxDepth: z.literal(6),
  maxFields: z.literal(500),
  fields: z.array(mongoInferredFieldSchema),
  warnings: z.array(z.string()),
  durationMs: z.number().nonnegative(),
});

export type MongoIndexKey = z.infer<typeof mongoIndexKeySchema>;
export type MongoIndexInfo = z.infer<typeof mongoIndexInfoSchema>;
export type MongoCollectionOptions = z.infer<
  typeof mongoCollectionOptionsSchema
>;
export type MongoCollectionInfo = z.infer<typeof mongoCollectionInfoSchema>;
export type MongoSnapshot = z.infer<typeof mongoSnapshotSchema>;
export type MongoTypeShare = z.infer<typeof mongoTypeShareSchema>;
export type MongoInferredRef = z.infer<typeof mongoInferredRefSchema>;
export type MongoInferredField = z.infer<typeof mongoInferredFieldSchema>;
export type MongoCollectionSchema = z.infer<
  typeof mongoCollectionSchemaResponseSchema
>;

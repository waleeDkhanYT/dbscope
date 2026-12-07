import { z } from "zod";
import { MAX_URI_LENGTH } from "@/server/security/uri/common";

export const mongoDatabaseNameSchema = z
  .string()
  .min(1, "Database name is required.")
  .max(64, "Database name is too long.")
  .refine(
    (name) =>
      !/[\x00-\x1f\x7f\s/\\.$"<>:|?*]/.test(name) &&
      !name.toLowerCase().startsWith("system."),
    "Invalid database name."
  );

export const mongoCollectionNameSchema = z
  .string()
  .min(1, "Collection name is required.")
  .max(120, "Collection name is too long.")
  .refine(
    (name) =>
      !/[\x00-\x1f\x7f]/.test(name) &&
      !name.includes("$") &&
      !name.toLowerCase().startsWith("system."),
    "Invalid collection name."
  );

export const mongoOverviewRequestSchema = z
  .object({
    uri: z.string().min(1).max(MAX_URI_LENGTH),
    database: mongoDatabaseNameSchema.optional(),
  })
  .strict();

export const mongoCollectionSchemaRequestSchema = z
  .object({
    uri: z.string().min(1).max(MAX_URI_LENGTH),
    database: mongoDatabaseNameSchema,
    collection: mongoCollectionNameSchema,
    sampleSize: z.number().int().min(1).max(1000).default(200),
  })
  .strict();

export type MongoOverviewRequest = z.infer<typeof mongoOverviewRequestSchema>;
export type MongoCollectionSchemaRequest = z.infer<
  typeof mongoCollectionSchemaRequestSchema
>;

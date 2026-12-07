import { z } from "zod";
import { MAX_URI_LENGTH } from "@/server/security/uri/common";

export const postgresInspectRequestSchema = z
  .object({
    uri: z.string().min(1).max(MAX_URI_LENGTH),
  })
  .strict();

export type PostgresInspectRequest = z.infer<
  typeof postgresInspectRequestSchema
>;

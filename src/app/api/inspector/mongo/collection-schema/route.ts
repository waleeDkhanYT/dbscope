import { mongoCollectionSchemaRequestSchema } from "@/features/inspector/mongo/schemas";
import { introspectMongoCollectionSchema } from "@/features/inspector/mongo/service";
import { secureRoute } from "@/server/security";

// Next.js 16 cacheComponents runs route handlers on Node.js runtime by default.
// 30s covers TLS handshake + $sample (maxTimeMS 10s) + in-memory schema inference.
export const maxDuration = 30;

export const POST = secureRoute({
  roles: ["user", "super_admin"],
  schema: mongoCollectionSchemaRequestSchema,
  rateLimit: "introspection",
  auditAction: "inspector.mongo.collection_schema",
  handler: async ({ session, input }) => {
    return introspectMongoCollectionSchema({
      uri: input.uri,
      database: input.database,
      collection: input.collection,
      sampleSize: input.sampleSize,
      userId: session.user.id,
    });
  },
  auditMetadata: (res, input) => ({
    engine: "mongo",
    sampleSize: input.sampleSize,
    sampledCount: res.sampled,
    fieldCount: res.fields.length,
    durationMs: res.durationMs,
  }),
});

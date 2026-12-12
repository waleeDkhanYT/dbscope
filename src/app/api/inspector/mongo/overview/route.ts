import { mongoOverviewRequestSchema } from "@/features/inspector/mongo/schemas";
import { introspectMongoOverview } from "@/features/inspector/mongo/service";
import { secureRoute } from "@/server/security";

// Next.js 16 cacheComponents runs route handlers on Node.js runtime by default.
// 30s covers SRV/TLS handshake + capped metadata & index listing.
export const maxDuration = 30;

export const POST = secureRoute({
  roles: ["user", "super_admin"],
  schema: mongoOverviewRequestSchema,
  rateLimit: "introspection",
  auditAction: "inspector.mongo.overview",
  handler: async ({ session, input }) => {
    return introspectMongoOverview({
      uri: input.uri,
      database: input.database,
      userId: session.user.id,
    });
  },
  auditMetadata: (res) => ({
    engine: "mongo",
    durationMs: res.durationMs,
    collectionCount: res.collections.length,
    databaseCount: res.databases.length,
    warningCount: res.warnings.length,
  }),
});

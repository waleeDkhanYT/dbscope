import { introspectPostgres } from "@/features/inspector/postgres/service";
import { postgresInspectRequestSchema } from "@/features/inspector/postgres/schemas";
import { secureRoute } from "@/server/security";

// Next.js 16 cacheComponents runs route handlers on Node.js runtime by default.
// 30s covers initial 8s + Neon scale-to-zero 15s retry + read-only catalog queries.
export const maxDuration = 30;

export const POST = secureRoute({
  roles: ["user", "super_admin"],
  schema: postgresInspectRequestSchema,
  rateLimit: "introspection",
  auditAction: "inspector.postgres.run",
  handler: async ({ session, input }) => {
    return introspectPostgres({
      uri: input.uri,
      userId: session.user.id,
    });
  },
  auditMetadata: (res) => ({
    engine: "pg",
    durationMs: res.durationMs,
    schemaCount: res.schemas.length,
    tableCount: res.tables.length,
    relationCount: res.relations.length,
    warningCount: res.warnings.length,
  }),
});

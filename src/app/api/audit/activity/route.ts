import { z } from "zod";
import { db } from "@/server/db/client";
import { auditLog } from "@/server/db/schema";
import { secureRoute } from "@/server/security";

const clientActivitySchema = z
  .object({
    event: z.enum([
      "inspector.uri.invalid",
      "inspector.export.downloaded",
      "inspector.session.cleared",
    ]),
    engine: z.enum(["postgres", "mongo"]).optional(),
    reason: z
      .enum([
        "scheme_mismatch",
        "missing_scheme",
        "whitespace_or_control",
        "too_long",
        "malformed_uri",
        "manual_clear",
        "idle_timeout",
        "hidden_tab_timeout",
        "export_download",
      ])
      .optional(),
    format: z
      .enum(["sql", "drizzle", "prisma", "typescript", "mongoose", "markdown", "json"])
      .optional(),
  })
  .strict();

export const POST = secureRoute({
  roles: ["user", "super_admin"],
  schema: clientActivitySchema,
  rateLimit: "admin",
  handler: async ({
    session,
    input,
    clientIp,
    deviceName,
    ipHash,
    userAgentHash,
  }) => {
    const metadata: Record<string, string | number | boolean | null> = {
      status: input.event === "inspector.uri.invalid" ? "error" : "success",
      source: "client",
      ip: clientIp,
      device: deviceName,
    };
    if (input.event === "inspector.uri.invalid") {
      metadata.errorCode = "INVALID_URI";
    }
    if (input.engine) metadata.engine = input.engine;
    if (input.reason) metadata.reason = input.reason;
    if (input.format) metadata.format = input.format;

    await db.insert(auditLog).values({
      actorUserId: session.user.id,
      action: input.event,
      targetUserId: session.user.id,
      metadata,
      ipHash,
      userAgentHash,
    });

    return { ok: true };
  },
});

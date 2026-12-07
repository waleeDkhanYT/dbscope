import { revokeOwnSessionSchema } from "@/features/admin/schemas";
import { revokeOwnSession } from "@/features/admin/services";
import { secureRoute } from "@/server/security";

export const POST = secureRoute({
  roles: ["super_admin"],
  schema: revokeOwnSessionSchema,
  rateLimit: "admin",
  handler: async ({ session, input, ipHash, userAgentHash }) => {
    return revokeOwnSession(
      { actorUserId: session.user.id, ipHash, userAgentHash },
      input.sessionId
    );
  },
});

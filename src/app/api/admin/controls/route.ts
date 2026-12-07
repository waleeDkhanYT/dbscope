import { controlsActionSchema } from "@/features/admin/schemas";
import { performAdminControlAction } from "@/features/admin/services";
import { secureRoute } from "@/server/security";

export const POST = secureRoute({
  roles: ["super_admin"],
  schema: controlsActionSchema,
  rateLimit: "admin",
  handler: async ({ session, input, ipHash, userAgentHash }) => {
    return performAdminControlAction(
      { actorUserId: session.user.id, ipHash, userAgentHash },
      input
    );
  },
});

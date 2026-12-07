import { userActionSchema } from "@/features/admin/schemas";
import { performAdminUserAction } from "@/features/admin/services";
import { secureRoute } from "@/server/security";

export const POST = secureRoute({
  roles: ["super_admin"],
  schema: userActionSchema,
  rateLimit: "admin",
  handler: async ({ session, input, ipHash, userAgentHash }) => {
    return performAdminUserAction(
      { actorUserId: session.user.id, ipHash, userAgentHash },
      input
    );
  },
});

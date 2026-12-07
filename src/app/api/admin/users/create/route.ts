import { createUserSchema } from "@/features/admin/schemas";
import { createAdminUser } from "@/features/admin/services";
import { secureRoute } from "@/server/security";

export const POST = secureRoute({
  roles: ["super_admin"],
  schema: createUserSchema,
  rateLimit: "admin",
  handler: async ({ session, input, ipHash, userAgentHash }) => {
    return createAdminUser(
      { actorUserId: session.user.id, ipHash, userAgentHash },
      input
    );
  },
});

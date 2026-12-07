import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";

export const ac = createAccessControl(defaultStatements);

// Standard user has no admin capabilities.
export const userRole = ac.newRole({
  user: [],
  session: [],
});

// super_admin is restricted to user and session lifecycle management;
// impersonation is explicitly omitted and super_admin has no data access.
export const superAdminRole = ac.newRole({
  user: [
    "create",
    "list",
    "set-role",
    "ban",
    "delete",
    "set-password",
    "get",
    "update",
  ],
  session: ["list", "revoke", "delete"],
});

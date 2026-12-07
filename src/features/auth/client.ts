"use client";

import {
  adminClient,
  inferAdditionalFields,
  twoFactorClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { AuthInstance } from "@/server/auth/config";

export const authClient = createAuthClient({
  plugins: [
    inferAdditionalFields<AuthInstance>(),
    adminClient(),
    twoFactorClient(),
  ],
});

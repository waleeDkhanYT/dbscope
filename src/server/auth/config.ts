import { createHmac } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getIP } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { nextCookies } from "better-auth/next-js";
import { admin, twoFactor } from "better-auth/plugins";
import { env } from "@/env";
import { db } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { betterAuthSecondaryStorage } from "@/server/security/redis";
import {
  clearFailedLogins,
  isLoginLocked,
  recordFailedLogin,
} from "./login-ratelimit";
import { ac, superAdminRole, userRole } from "./permissions";

const SESSION_EXPIRES_IN_SECONDS = 60 * 60 * 8; // 8 hours
const SESSION_UPDATE_AGE_SECONDS = 60 * 30; // 30 minutes
const MIN_FAILED_SIGNIN_MS = 250;

const isProduction = process.env.NODE_ENV === "production";

function hashAuditValue(domain: string, value: string): string {
  return createHmac("sha256", env.AUDIT_HASH_PEPPER)
    .update(`${domain}:${value.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 32);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const auth = betterAuth({
  appName: "dbscope",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  secondaryStorage: betterAuthSecondaryStorage,
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
  },
  user: {
    additionalFields: {
      mustChangePassword: {
        type: "boolean",
        required: true,
        defaultValue: true,
        input: false,
      },
      dailyIntrospectionLimit: {
        type: "number",
        required: true,
        defaultValue: 50,
        input: false,
      },
    },
  },
  session: {
    expiresIn: SESSION_EXPIRES_IN_SECONDS,
    updateAge: SESSION_UPDATE_AGE_SECONDS,
    storeSessionInDatabase: true,
  },
  rateLimit: {
    enabled: true,
    storage: "secondary-storage",
    window: 60,
    max: 60,
  },
  advanced: {
    // __Host- cookies require HTTPS + Secure + Path=/ and no Domain attribute.
    cookiePrefix: isProduction ? "__Host-dbscope" : "dbscope",
    useSecureCookies: isProduction,
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      secure: isProduction,
      path: "/",
    },
  },
  databaseHooks: {
    user: {
      update: {
        after: async (user, ctx) => {
          if (
            ctx &&
            "banned" in user &&
            user.banned === true &&
            typeof user.id === "string"
          ) {
            await ctx.context.internalAdapter.deleteSessions([user.id]);
          }
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/email") {
        const body = ctx.body as { email?: unknown } | undefined;
        const email =
          typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
        const ip = getIP(ctx.request ?? new Request(env.BETTER_AUTH_URL), ctx.context.options) ?? "unknown";

        if (email && (await isLoginLocked(ip, email))) {
          await db
            .insert(schema.auditLog)
            .values({
              actorUserId: null,
              action: "auth.login.locked",
              targetUserId: null,
              metadata: {},
              ipHash: hashAuditValue("ip", ip),
              userAgentHash: null,
            })
            .catch(() => {});
          throw new APIError("TOO_MANY_REQUESTS", {
            message: "Invalid credentials",
          });
        }
        return {
          context: {
            ...ctx,
            _loginAttempt: { ip, email, startedAt: Date.now() },
          },
        };
      }

      if (
        ctx.path === "/change-password" ||
        ctx.path === "/reset-password" ||
        ctx.path === "/admin/create-user" ||
        ctx.path === "/admin/set-user-password"
      ) {
        const body = ctx.body as
          | {
              email?: unknown;
              password?: unknown;
              newPassword?: unknown;
              currentPassword?: unknown;
            }
          | undefined;
        const candidatePassword =
          typeof body?.newPassword === "string"
            ? body.newPassword
            : typeof body?.password === "string"
              ? body.password
              : undefined;

        if (candidatePassword) {
          const sessionEmail = ctx.context.session?.user?.email;
          const targetEmail =
            typeof body?.email === "string" ? body.email : sessionEmail;
          if (
            targetEmail &&
            candidatePassword.trim().toLowerCase() ===
              targetEmail.trim().toLowerCase()
          ) {
            throw new APIError("BAD_REQUEST", {
              message: "Password must not match your email address.",
            });
          }

          if (
            ctx.path === "/change-password" &&
            typeof body?.currentPassword === "string" &&
            candidatePassword === body.currentPassword
          ) {
            throw new APIError("BAD_REQUEST", {
              message: "New password must differ from your current password.",
            });
          }
        }
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/email") {
        const attempt = (
          ctx as unknown as {
            _loginAttempt?: { ip: string; email: string; startedAt: number };
          }
        )._loginAttempt;
        const returned = ctx.context.returned;
        const failed =
          returned instanceof APIError ||
          (returned instanceof Response && !returned.ok);

        if (failed) {
          if (attempt?.email) {
            await recordFailedLogin(attempt.ip, attempt.email);
            await db
              .insert(schema.auditLog)
              .values({
                actorUserId: null,
                action: "auth.login.failed",
                targetUserId: null,
                metadata: {},
                ipHash: hashAuditValue("ip", attempt.ip),
                userAgentHash: null,
              })
              .catch(() => {});
          }
          const elapsed = attempt ? Date.now() - attempt.startedAt : 0;
          if (elapsed < MIN_FAILED_SIGNIN_MS) {
            await sleep(MIN_FAILED_SIGNIN_MS - elapsed);
          }
          throw new APIError("UNAUTHORIZED", {
            message: "Invalid credentials",
          });
        }

        if (attempt?.email) {
          await clearFailedLogins(attempt.ip, attempt.email);
        }
      }

      if (ctx.path === "/change-password") {
        const returned = ctx.context.returned;
        const succeeded =
          !(returned instanceof APIError) &&
          !(returned instanceof Response && !returned.ok);
        const currentSession = ctx.context.session;
        if (succeeded && currentSession?.user?.id) {
          const userId = currentSession.user.id;
          const updatedUser = await ctx.context.internalAdapter.updateUser(
            userId,
            {
              mustChangePassword: false,
            }
          );
          await ctx.context.internalAdapter.deleteSessions([userId]);
          const rotatedSession =
            await ctx.context.internalAdapter.createSession(userId);
          await setSessionCookie(ctx, {
            session: rotatedSession,
            user: updatedUser,
          });
        }
      }
    }),
  },
  plugins: [
    admin({
      ac,
      roles: {
        user: userRole,
        super_admin: superAdminRole,
      },
      defaultRole: "user",
      adminRoles: ["super_admin"],
      allowImpersonatingAdmins: false,
    }),
    twoFactor({
      issuer: env.TWO_FACTOR_ISSUER,
      backupCodeOptions: {
        amount: 10,
        length: 10,
      },
    }),
    nextCookies(),
  ],
});

export type AuthInstance = typeof auth;
export type AuthSession = typeof auth.$Infer.Session;

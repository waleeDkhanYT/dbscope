import { createHmac } from "node:crypto";
import { after } from "next/server";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getIP } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { nextCookies } from "better-auth/next-js";
import { admin, twoFactor } from "better-auth/plugins";
import { env } from "@/env";
import { db } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { extractClientIp, parseDeviceName } from "@/server/security/client-info";
import { betterAuthSecondaryStorage } from "@/server/security/redis";
import {
  clearFailedLogins,
  isLoginLocked,
  recordFailedLogin,
} from "./login-ratelimit";
import { ac, superAdminRole, userRole } from "./permissions";

const SESSION_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 7; // 7 days
const SESSION_UPDATE_AGE_SECONDS = 60 * 60; // 1 hour sliding refresh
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

function runInBackground(task: () => Promise<void>): void {
  try {
    after(async () => {
      await task().catch(() => {});
    });
  } catch {
    void task().catch(() => {});
  }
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
    cookieCache: {
      enabled: true,
      maxAge: 60, // 60s signed cache eliminates redundant session DB/Redis hits during redirects
    },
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
      const hdrs = ctx.headers ?? ctx.request?.headers;
      const clientIp = extractClientIp(hdrs);
      const deviceName = parseDeviceName(hdrs?.get("user-agent"));
      const ipHash = hashAuditValue("ip", clientIp);
      const userAgentHash = hashAuditValue(
        "ua",
        hdrs?.get("user-agent") ?? "unknown"
      );

      const returned = ctx.context.returned;
      const succeeded =
        !(returned instanceof APIError) &&
        !(returned instanceof Response && !returned.ok);

      if (ctx.path === "/sign-in/email") {
        const attempt = (
          ctx as unknown as {
            _loginAttempt?: { ip: string; email: string; startedAt: number };
          }
        )._loginAttempt;

        if (!succeeded) {
          if (attempt?.email) {
            runInBackground(async () => {
              await Promise.all([
                recordFailedLogin(attempt.ip, attempt.email),
                db.insert(schema.auditLog).values({
                  actorUserId: null,
                  action: "auth.login.failed",
                  targetUserId: null,
                  metadata: {
                    emailHashPrefix: hashAuditValue("email", attempt.email).slice(
                      0,
                      8
                    ),
                    ip: attempt.ip,
                    device: deviceName,
                  },
                  ipHash: hashAuditValue("ip", attempt.ip),
                  userAgentHash,
                }),
              ]);
            });
          }
          const elapsed = attempt ? Date.now() - attempt.startedAt : 0;
          if (elapsed < MIN_FAILED_SIGNIN_MS) {
            await sleep(MIN_FAILED_SIGNIN_MS - elapsed);
          }
          throw new APIError("UNAUTHORIZED", {
            message: "Invalid credentials",
          });
        }

        const newSessionUserId =
          ctx.context.newSession?.user?.id ??
          ctx.context.session?.user?.id ??
          null;
        const twoFactorRedirect =
          typeof returned === "object" &&
          returned !== null &&
          "twoFactorRedirect" in returned
            ? Boolean((returned as { twoFactorRedirect?: boolean }).twoFactorRedirect)
            : false;

        runInBackground(async () => {
          await Promise.all([
            attempt?.email
              ? clearFailedLogins(attempt.ip, attempt.email)
              : Promise.resolve(),
            db.insert(schema.auditLog).values({
              actorUserId: newSessionUserId,
              action: "auth.login.success",
              targetUserId: newSessionUserId,
              metadata: {
                twoFactorChallenge: twoFactorRedirect,
                ip: clientIp,
                device: deviceName,
              },
              ipHash,
              userAgentHash,
            }),
          ]);
        });
      }

      if (ctx.path === "/change-password") {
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
          runInBackground(() =>
            db.insert(schema.auditLog).values({
              actorUserId: userId,
              action: "auth.password.changed",
              targetUserId: userId,
              metadata: {
                mustChangeCleared: true,
                sessionsRotated: true,
                ip: clientIp,
                device: deviceName,
              },
              ipHash,
              userAgentHash,
            }).then(() => undefined)
          );
        }
      }

      if (
        ctx.path === "/two-factor/verify-totp" ||
        ctx.path === "/two-factor/verify-backup-code"
      ) {
        const actorId =
          ctx.context.newSession?.user?.id ??
          ctx.context.session?.user?.id ??
          null;
        runInBackground(() =>
          db.insert(schema.auditLog).values({
            actorUserId: actorId,
            action: succeeded
              ? "auth.two_factor.verified"
              : "auth.two_factor.failed",
            targetUserId: actorId,
            metadata: {
              method:
                ctx.path === "/two-factor/verify-backup-code"
                  ? "backup_code"
                  : "totp",
              ip: clientIp,
              device: deviceName,
            },
            ipHash,
            userAgentHash,
          }).then(() => undefined)
        );
      }

      if (ctx.path === "/two-factor/enable" && succeeded) {
        const actorId = ctx.context.session?.user?.id ?? null;
        runInBackground(() =>
          db.insert(schema.auditLog).values({
            actorUserId: actorId,
            action: "auth.two_factor.enabled",
            targetUserId: actorId,
            metadata: { ip: clientIp, device: deviceName },
            ipHash,
            userAgentHash,
          }).then(() => undefined)
        );
      }

      if (ctx.path === "/two-factor/disable" && succeeded) {
        const actorId = ctx.context.session?.user?.id ?? null;
        runInBackground(() =>
          db.insert(schema.auditLog).values({
            actorUserId: actorId,
            action: "auth.two_factor.disabled",
            targetUserId: actorId,
            metadata: { ip: clientIp, device: deviceName },
            ipHash,
            userAgentHash,
          }).then(() => undefined)
        );
      }

      if (ctx.path === "/sign-out" && succeeded) {
        const actorId = ctx.context.session?.user?.id ?? null;
        runInBackground(() =>
          db.insert(schema.auditLog).values({
            actorUserId: actorId,
            action: "auth.logout",
            targetUserId: actorId,
            metadata: { ip: clientIp, device: deviceName },
            ipHash,
            userAgentHash,
          }).then(() => undefined)
        );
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

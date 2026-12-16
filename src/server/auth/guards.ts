import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { isTwoFactorExemptEmail } from "@/features/auth/flow";
import { auth, type AuthSession } from "./config";

const getRequestSession = cache(async (): Promise<AuthSession | null> => {
  const hdrs = await headers();
  return auth.api.getSession({ headers: hdrs });
});

export type AppRole = "user" | "super_admin";

export type AuthGuardErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "PASSWORD_CHANGE_REQUIRED"
  | "TWO_FACTOR_REQUIRED";

export class AuthGuardError extends Error {
  public readonly statusCode: 401 | 403;
  public readonly code: AuthGuardErrorCode;

  constructor(
    statusCode: 401 | 403,
    code: AuthGuardErrorCode,
    message: string
  ) {
    super(message);
    this.name = "AuthGuardError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

function isUserBanned(user: AuthSession["user"]): boolean {
  if (!user.banned) {
    return false;
  }
  if (!user.banExpires) {
    return true;
  }
  return new Date(user.banExpires).getTime() > Date.now();
}

export async function requireSession(
  requestHeaders?: Headers
): Promise<AuthSession> {
  const session = requestHeaders
    ? await auth.api.getSession({ headers: requestHeaders })
    : await getRequestSession();

  if (!session) {
    throw new AuthGuardError(401, "UNAUTHORIZED", "Authentication required.");
  }

  if (isUserBanned(session.user)) {
    throw new AuthGuardError(403, "FORBIDDEN", "Account is suspended.");
  }

  return session;
}

export async function requireRole(
  role: AppRole,
  requestHeaders?: Headers
): Promise<AuthSession> {
  const session = await requireSession(requestHeaders);

  if (session.user.role !== role) {
    throw new AuthGuardError(403, "FORBIDDEN", "Insufficient permissions.");
  }

  return session;
}

export async function requireReadyUser(
  requestHeaders?: Headers
): Promise<AuthSession> {
  const session = await requireSession(requestHeaders);

  if (session.user.mustChangePassword) {
    throw new AuthGuardError(
      403,
      "PASSWORD_CHANGE_REQUIRED",
      "Password change required before accessing this resource."
    );
  }

  // Better Auth's twoFactor plugin only issues a full session after 2FA verification
  // completes; checking twoFactorEnabled ensures 2FA is enrolled and verified
  // (unless the account is explicitly exempt).
  if (
    !session.user.twoFactorEnabled &&
    !isTwoFactorExemptEmail(session.user.email)
  ) {
    throw new AuthGuardError(
      403,
      "TWO_FACTOR_REQUIRED",
      "Two-factor authentication enrollment is required."
    );
  }

  return session;
}

export async function requireReadySuperAdmin(
  requestHeaders?: Headers
): Promise<AuthSession> {
  const session = await requireReadyUser(requestHeaders);

  if (session.user.role !== "super_admin") {
    throw new AuthGuardError(403, "FORBIDDEN", "Insufficient permissions.");
  }

  return session;
}

import { beforeEach, describe, expect, it, vi } from "vitest";

const { getSessionMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("@/server/auth/config", () => ({
  auth: {
    api: {
      getSession: getSessionMock,
    },
  },
}));

import {
  AuthGuardError,
  requireReadyUser,
  requireRole,
  requireSession,
} from "@/server/auth/guards";

function makeSession(overrides?: {
  email?: string;
  role?: string;
  banned?: boolean;
  banExpires?: Date | null;
  mustChangePassword?: boolean;
  twoFactorEnabled?: boolean;
}) {
  return {
    session: {
      id: "sess_1",
      userId: "user_1",
      token: "tok_1",
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    user: {
      id: "user_1",
      email: overrides?.email ?? "user@example.com",
      name: "Test User",
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      role: overrides?.role ?? "user",
      banned: overrides?.banned ?? false,
      banExpires: overrides?.banExpires ?? null,
      mustChangePassword: overrides?.mustChangePassword ?? false,
      twoFactorEnabled: overrides?.twoFactorEnabled ?? true,
      dailyIntrospectionLimit: 50,
    },
  };
}

describe("auth guards", () => {
  beforeEach(() => {
    getSessionMock.mockReset();
  });

  it("requireSession throws 401 when unauthenticated", async () => {
    getSessionMock.mockResolvedValue(null);
    await expect(requireSession(new Headers())).rejects.toMatchObject({
      name: "AuthGuardError",
      statusCode: 401,
      code: "UNAUTHORIZED",
    });
  });

  it("requireSession throws 403 when user is banned", async () => {
    getSessionMock.mockResolvedValue(makeSession({ banned: true }));
    await expect(requireSession(new Headers())).rejects.toMatchObject({
      name: "AuthGuardError",
      statusCode: 403,
      code: "FORBIDDEN",
    });
  });

  it("requireSession allows user whose ban has expired", async () => {
    const expired = new Date(Date.now() - 60_000);
    getSessionMock.mockResolvedValue(
      makeSession({ banned: true, banExpires: expired })
    );
    const session = await requireSession(new Headers());
    expect(session.user.id).toBe("user_1");
  });

  it("requireRole enforces super_admin role", async () => {
    getSessionMock.mockResolvedValue(makeSession({ role: "user" }));
    await expect(
      requireRole("super_admin", new Headers())
    ).rejects.toBeInstanceOf(AuthGuardError);

    getSessionMock.mockResolvedValue(makeSession({ role: "super_admin" }));
    const session = await requireRole("super_admin", new Headers());
    expect(session.user.role).toBe("super_admin");
  });

  it("requireReadyUser rejects mustChangePassword=true", async () => {
    getSessionMock.mockResolvedValue(
      makeSession({ mustChangePassword: true, twoFactorEnabled: true })
    );
    await expect(requireReadyUser(new Headers())).rejects.toMatchObject({
      statusCode: 403,
      code: "PASSWORD_CHANGE_REQUIRED",
    });
  });

  it("requireReadyUser rejects twoFactorEnabled=false", async () => {
    getSessionMock.mockResolvedValue(
      makeSession({ mustChangePassword: false, twoFactorEnabled: false })
    );
    await expect(requireReadyUser(new Headers())).rejects.toMatchObject({
      statusCode: 403,
      code: "TWO_FACTOR_REQUIRED",
    });
  });

  it("requireReadyUser allows 2FA-exempt user@dbscope.com without 2FA", async () => {
    getSessionMock.mockResolvedValue(
      makeSession({
        email: "user@dbscope.com",
        mustChangePassword: false,
        twoFactorEnabled: false,
      })
    );
    const session = await requireReadyUser(new Headers());
    expect(session.user.email).toBe("user@dbscope.com");
  });

  it("requireReadyUser succeeds when session, password, and 2FA are satisfied", async () => {
    getSessionMock.mockResolvedValue(
      makeSession({ mustChangePassword: false, twoFactorEnabled: true })
    );
    const session = await requireReadyUser(new Headers());
    expect(session.user.id).toBe("user_1");
  });
});

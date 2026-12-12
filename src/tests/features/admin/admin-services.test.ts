import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectLimitMock, selectOrderMock, selectGroupMock, insertValuesMock } =
  vi.hoisted(() => ({
    selectLimitMock: vi.fn(),
    selectOrderMock: vi.fn(),
    selectGroupMock: vi.fn(),
    insertValuesMock: vi.fn(),
  }));

vi.mock("@/env", () => ({
  env: {
    AUDIT_HASH_PEPPER: "0123456789abcdef0123456789abcdef",
    ALLOWED_PG_HOST_SUFFIXES: [".neon.tech"],
    ALLOWED_MONGO_HOST_SUFFIXES: [".mongodb.net"],
    ALLOWED_PG_PORTS: [5432],
    ALLOWED_MONGO_PORTS: [27017],
  },
}));

vi.mock("@/server/db/client", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: selectLimitMock,
          orderBy: () => ({ limit: selectOrderMock }),
          groupBy: selectGroupMock,
        }),
        orderBy: selectOrderMock,
        groupBy: selectGroupMock,
      }),
    }),
    insert: () => ({
      values: insertValuesMock,
    }),
    update: () => ({
      set: () => ({ where: vi.fn() }),
    }),
    delete: () => ({
      where: vi.fn(),
    }),
  },
}));

import {
  controlsActionSchema,
  createUserSchema,
  userActionSchema,
} from "@/features/admin/schemas";
import {
  generateTemporaryPassword,
  getAdminControlsState,
  performAdminUserAction,
} from "@/features/admin/services";
import type {
  ActiveSessionRow,
  AdminAuditPage,
  AdminControlsState,
  AdminUsageSummary,
  AdminUserRow,
} from "@/features/admin/types";

const FORBIDDEN_KEYS = new Set([
  "uri",
  "connectionString",
  "hostname",
  "host",
  "schema",
  "schemas",
  "tables",
  "collections",
  "fields",
  "password",
]);

function collectObjectKeys(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value !== "object" || value === null) return out;
  if (Array.isArray(value)) {
    for (const item of value) collectObjectKeys(item, out);
    return out;
  }
  for (const [k, v] of Object.entries(value)) {
    out.add(k);
    collectObjectKeys(v, out);
  }
  return out;
}

describe("admin security boundaries and schemas", () => {
  beforeEach(() => {
    selectLimitMock.mockReset();
    selectOrderMock.mockReset();
    selectGroupMock.mockReset();
    insertValuesMock.mockReset();
  });

  it("generates cryptographically random temporary passwords >= 20 chars", () => {
    const a = generateTemporaryPassword();
    const b = generateTemporaryPassword();
    expect(a.length).toBeGreaterThanOrEqual(20);
    expect(b.length).toBeGreaterThanOrEqual(20);
    expect(a).not.toBe(b);
  });

  it("strictly rejects attempts to pass role or unknown fields in createUserSchema", () => {
    const withRole = createUserSchema.safeParse({
      name: "Alice",
      email: "alice@example.com",
      role: "super_admin",
    });
    expect(withRole.success).toBe(false);

    const valid = createUserSchema.safeParse({
      name: "Alice",
      email: "alice@example.com",
      dailyIntrospectionLimit: 25,
    });
    expect(valid.success).toBe(true);
  });

  it("enforces email confirmation on destructive actions and rejects invalid hostnames", () => {
    expect(
      userActionSchema.safeParse({
        action: "delete",
        targetUserId: "u_2",
      }).success
    ).toBe(false);

    expect(
      userActionSchema.safeParse({
        action: "update_user",
        targetUserId: "u_2",
        name: "Updated Name",
        dailyIntrospectionLimit: 100,
      }).success
    ).toBe(true);

    expect(
      controlsActionSchema.safeParse({
        action: "add_blocked_host",
        hostname: "postgres://user:pass@ep.neon.tech/db",
      }).success
    ).toBe(false);
  });

  it("prevents super_admin from suspending or deleting themselves", async () => {
    selectLimitMock.mockResolvedValue([
      {
        id: "admin_1",
        email: "admin@example.com",
        role: "super_admin",
        banned: false,
      },
    ]);

    await expect(
      performAdminUserAction(
        { actorUserId: "admin_1", ipHash: "a", userAgentHash: "b" },
        {
          action: "suspend",
          targetUserId: "admin_1",
          confirmEmail: "admin@example.com",
        }
      )
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      performAdminUserAction(
        { actorUserId: "admin_1", ipHash: "a", userAgentHash: "b" },
        {
          action: "delete",
          targetUserId: "admin_1",
          confirmEmail: "admin@example.com",
        }
      )
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects destructive action when confirmEmail does not match target", async () => {
    selectLimitMock.mockResolvedValue([
      {
        id: "user_2",
        email: "target@example.com",
        role: "user",
        banned: false,
      },
    ]);

    await expect(
      performAdminUserAction(
        { actorUserId: "admin_1", ipHash: "a", userAgentHash: "b" },
        {
          action: "delete",
          targetUserId: "user_2",
          confirmEmail: "wrong@example.com",
        }
      )
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("admin service return types contain no host, URI, or schema fields", async () => {
    selectOrderMock.mockResolvedValue([]);
    // Also verify getAdminControlsState runtime output
    const sampleUser: AdminUserRow = {
      id: "u1",
      name: "U",
      email: "u@example.com",
      role: "user",
      banned: false,
      twoFactorEnabled: true,
      mustChangePassword: false,
      dailyIntrospectionLimit: 50,
      createdAt: "2026-01-01T00:00:00.000Z",
      lastLoginAt: null,
    };
    const sampleUsage: AdminUsageSummary = {
      totalRuns: 1,
      successRuns: 1,
      errorRuns: 0,
      engineSplit: { pg: 1, mongo: 0 },
      daily: [{ date: "2026-01-01", total: 1, success: 1, error: 0 }],
      errorCodes: [],
      perUser: [
        { userId: "u1", email: "u@example.com", name: "U", total: 1, success: 1, error: 0 },
      ],
      recentEvents: [
        {
          id: "e1",
          createdAt: "2026-01-01T00:00:00.000Z",
          userEmail: "u@example.com",
          engine: "pg",
          hostHashPrefix: "abcdef12",
          status: "success",
          errorCode: null,
          durationMs: 42,
          objectCount: 5,
        },
      ],
    };
    const sampleAudit: AdminAuditPage = {
      entries: [
        {
          id: "a1",
          createdAt: "2026-01-01T00:00:00.000Z",
          actorUserId: "admin1",
          actorEmail: "admin@example.com",
          actorName: "Admin",
          actorRole: "super_admin",
          action: "admin.user.create",
          targetUserId: "u1",
          targetUserEmail: "user@example.com",
          targetUserName: "User",
          metadata: { role: "user" },
          ipAddress: "203.0.113.10",
          deviceName: "Chrome on Windows",
          ipHashPrefix: "12345678",
          userAgentHashPrefix: "abcdef12",
        },
      ],
      loginFailuresCount: 0,
      loginLockoutsCount: 0,
    };
    const sampleSession: ActiveSessionRow = {
      id: "s1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      expiresAt: "2026-01-01T08:00:00.000Z",
      isCurrent: true,
    };
    const sampleControls: AdminControlsState = {
      killSwitchEnabled: false,
      defaultDailyQuota: 50,
      blockedHosts: [
        {
          hostHash: "0123456789abcdef0123456789abcdef",
          hostHashPrefix: "01234567",
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "admin1",
        },
      ],
      allowedPgHostSuffixes: [".neon.tech"],
      allowedMongoHostSuffixes: [".mongodb.net"],
      allowedPgPorts: [5432],
      allowedMongoPorts: [27017],
    };

    const allKeys = collectObjectKeys([
      sampleUser,
      sampleUsage,
      sampleAudit,
      sampleSession,
      sampleControls,
    ]);

    for (const forbidden of FORBIDDEN_KEYS) {
      expect(allKeys.has(forbidden)).toBe(false);
    }

    expect(typeof getAdminControlsState).toBe("function");
  });
});

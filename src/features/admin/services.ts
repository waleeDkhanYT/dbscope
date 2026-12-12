import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { env } from "@/env";
import { AuthGuardError } from "@/server/auth";
import { db } from "@/server/db/client";
import {
  account,
  appSetting,
  auditLog,
  hostBlocklist,
  introspectionEvent,
  session,
  twoFactor,
  user,
} from "@/server/db/schema";
import { hashHost } from "@/server/security/hash";
import type {
  ControlsActionInput,
  CreateUserInput,
  UserActionInput,
} from "./schemas";
import type {
  ActiveSessionRow,
  AdminAuditPage,
  AdminControlsState,
  AdminUsageSummary,
  AdminUserRow,
  CreateUserResult,
  ResetPasswordResult,
} from "./types";

export interface AuditContext {
  actorUserId: string;
  ipHash: string;
  userAgentHash: string;
}

export function generateTemporaryPassword(): string {
  // 18 random bytes -> 24 base64url chars (>= 20 chars, ~144 bits of entropy).
  return randomBytes(18).toString("base64url");
}

async function writeAudit(
  ctx: AuditContext,
  action: string,
  targetUserId: string | null,
  metadata: Record<string, string | number | boolean | null> = {}
): Promise<void> {
  await db.insert(auditLog).values({
    actorUserId: ctx.actorUserId,
    action,
    targetUserId,
    metadata,
    ipHash: ctx.ipHash,
    userAgentHash: ctx.userAgentHash,
  });
}

async function getDefaultDailyQuotaValue(): Promise<number> {
  const rows = await db
    .select({ value: appSetting.value })
    .from(appSetting)
    .where(eq(appSetting.key, "default_daily_quota"))
    .limit(1);
  const raw = rows[0]?.value?.limit;
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 1
    ? raw
    : 50;
}

async function countActiveSuperAdmins(): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(user)
    .where(and(eq(user.role, "super_admin"), eq(user.banned, false)));
  return rows[0]?.count ?? 0;
}

export async function listAdminUsers(): Promise<AdminUserRow[]> {
  const users = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      banned: user.banned,
      twoFactorEnabled: user.twoFactorEnabled,
      mustChangePassword: user.mustChangePassword,
      dailyIntrospectionLimit: user.dailyIntrospectionLimit,
      createdAt: user.createdAt,
    })
    .from(user)
    .orderBy(desc(user.createdAt));

  const lastLogins = await db
    .select({
      userId: session.userId,
      lastLoginAt: sql<Date | null>`max(${session.createdAt})`,
    })
    .from(session)
    .groupBy(session.userId);

  const lastLoginMap = new Map<string, string | null>();
  for (const row of lastLogins) {
    lastLoginMap.set(
      row.userId,
      row.lastLoginAt ? new Date(row.lastLoginAt).toISOString() : null
    );
  }

  return users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role ?? "user",
    banned: u.banned === true,
    twoFactorEnabled: u.twoFactorEnabled === true,
    mustChangePassword: u.mustChangePassword,
    dailyIntrospectionLimit: u.dailyIntrospectionLimit,
    createdAt: u.createdAt.toISOString(),
    lastLoginAt: lastLoginMap.get(u.id) ?? null,
  }));
}

export async function createAdminUser(
  ctx: AuditContext,
  input: CreateUserInput
): Promise<CreateUserResult> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, normalizedEmail))
    .limit(1);

  if (existing.length > 0) {
    throw new AuthGuardError(403, "FORBIDDEN", "User email already exists.");
  }

  const quota =
    input.dailyIntrospectionLimit ?? (await getDefaultDailyQuotaValue());
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const userId = randomUUID();
  const accountId = randomUUID();
  const now = new Date();

  await db.insert(user).values({
    id: userId,
    name: input.name.trim(),
    email: normalizedEmail,
    emailVerified: true,
    // Never allow creating or promoting super_admin via UI/API.
    role: "user",
    banned: false,
    twoFactorEnabled: false,
    mustChangePassword: true,
    dailyIntrospectionLimit: quota,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(account).values({
    id: accountId,
    accountId: userId,
    providerId: "credential",
    userId,
    password: passwordHash,
    createdAt: now,
    updatedAt: now,
  });

  await writeAudit(ctx, "admin.user.create", userId, {
    role: "user",
    dailyIntrospectionLimit: quota,
  });

  return {
    user: {
      id: userId,
      name: input.name.trim(),
      email: normalizedEmail,
      role: "user",
      banned: false,
      twoFactorEnabled: false,
      mustChangePassword: true,
      dailyIntrospectionLimit: quota,
      createdAt: now.toISOString(),
      lastLoginAt: null,
    },
    temporaryPassword,
  };
}

export async function performAdminUserAction(
  ctx: AuditContext,
  input: UserActionInput
): Promise<{ ok: true } | ResetPasswordResult> {
  const targetRows = await db
    .select({
      id: user.id,
      email: user.email,
      role: user.role,
      banned: user.banned,
    })
    .from(user)
    .where(eq(user.id, input.targetUserId))
    .limit(1);

  const target = targetRows[0];
  if (!target) {
    throw new AuthGuardError(403, "FORBIDDEN", "Target user not found.");
  }

  const verifyConfirmEmail = (confirmEmail: string) => {
    if (confirmEmail.trim().toLowerCase() !== target.email.toLowerCase()) {
      throw new AuthGuardError(
        403,
        "FORBIDDEN",
        "Confirmation email does not match target user."
      );
    }
  };

  switch (input.action) {
    case "suspend": {
      verifyConfirmEmail(input.confirmEmail);
      if (target.id === ctx.actorUserId) {
        throw new AuthGuardError(
          403,
          "FORBIDDEN",
          "You cannot suspend your own account."
        );
      }
      if (target.role === "super_admin" && (await countActiveSuperAdmins()) <= 1) {
        throw new AuthGuardError(
          403,
          "FORBIDDEN",
          "Cannot suspend the last active super_admin."
        );
      }
      await db
        .update(user)
        .set({ banned: true, banReason: input.reason ?? "Suspended by admin" })
        .where(eq(user.id, target.id));
      await db.delete(session).where(eq(session.userId, target.id));
      await writeAudit(ctx, "admin.user.suspend", target.id, {
        hasReason: Boolean(input.reason),
      });
      return { ok: true };
    }

    case "unsuspend": {
      await db
        .update(user)
        .set({ banned: false, banReason: null, banExpires: null })
        .where(eq(user.id, target.id));
      await writeAudit(ctx, "admin.user.unsuspend", target.id);
      return { ok: true };
    }

    case "delete": {
      verifyConfirmEmail(input.confirmEmail);
      if (target.id === ctx.actorUserId) {
        throw new AuthGuardError(
          403,
          "FORBIDDEN",
          "You cannot delete your own account."
        );
      }
      if (target.role === "super_admin" && (await countActiveSuperAdmins()) <= 1) {
        throw new AuthGuardError(
          403,
          "FORBIDDEN",
          "Cannot delete the last active super_admin."
        );
      }
      await db.delete(user).where(eq(user.id, target.id));
      await writeAudit(ctx, "admin.user.delete", target.id);
      return { ok: true };
    }

    case "reset_password": {
      verifyConfirmEmail(input.confirmEmail);
      const temporaryPassword = generateTemporaryPassword();
      const passwordHash = await hashPassword(temporaryPassword);

      await db
        .update(account)
        .set({ password: passwordHash, updatedAt: new Date() })
        .where(
          and(eq(account.userId, target.id), eq(account.providerId, "credential"))
        );
      await db
        .update(user)
        .set({ mustChangePassword: true })
        .where(eq(user.id, target.id));
      await db.delete(session).where(eq(session.userId, target.id));
      await writeAudit(ctx, "admin.user.reset_password", target.id);
      return { temporaryPassword };
    }

    case "revoke_sessions": {
      await db.delete(session).where(eq(session.userId, target.id));
      await writeAudit(ctx, "admin.user.revoke_sessions", target.id);
      return { ok: true };
    }

    case "set_quota": {
      await db
        .update(user)
        .set({ dailyIntrospectionLimit: input.dailyIntrospectionLimit })
        .where(eq(user.id, target.id));
      await writeAudit(ctx, "admin.user.set_quota", target.id, {
        dailyIntrospectionLimit: input.dailyIntrospectionLimit,
      });
      return { ok: true };
    }

    case "update_user": {
      await db
        .update(user)
        .set({
          name: input.name.trim(),
          dailyIntrospectionLimit: input.dailyIntrospectionLimit,
          updatedAt: new Date(),
        })
        .where(eq(user.id, target.id));
      await writeAudit(ctx, "admin.user.update", target.id, {
        dailyIntrospectionLimit: input.dailyIntrospectionLimit,
      });
      return { ok: true };
    }

    case "reset_2fa": {
      verifyConfirmEmail(input.confirmEmail);
      await db.delete(twoFactor).where(eq(twoFactor.userId, target.id));
      await db
        .update(user)
        .set({ twoFactorEnabled: false })
        .where(eq(user.id, target.id));
      await db.delete(session).where(eq(session.userId, target.id));
      await writeAudit(ctx, "admin.user.reset_2fa", target.id);
      return { ok: true };
    }
  }
}

export async function getAdminUsageSummary(): Promise<AdminUsageSummary> {
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

  const events = await db
    .select({
      id: introspectionEvent.id,
      createdAt: introspectionEvent.createdAt,
      userId: introspectionEvent.userId,
      engine: introspectionEvent.engine,
      hostHash: introspectionEvent.hostHash,
      status: introspectionEvent.status,
      errorCode: introspectionEvent.errorCode,
      durationMs: introspectionEvent.durationMs,
      objectCount: introspectionEvent.objectCount,
    })
    .from(introspectionEvent)
    .where(gte(introspectionEvent.createdAt, since))
    .orderBy(desc(introspectionEvent.createdAt))
    .limit(500);

  const users = await db
    .select({ id: user.id, email: user.email, name: user.name })
    .from(user);
  const userMap = new Map(users.map((u) => [u.id, u]));

  let successRuns = 0;
  let errorRuns = 0;
  let pgCount = 0;
  let mongoCount = 0;

  const dayMap = new Map<string, { total: number; success: number; error: number }>();
  const errorMap = new Map<string, number>();
  const perUserMap = new Map<string, { total: number; success: number; error: number }>();

  for (const ev of events) {
    if (ev.status === "success") successRuns += 1;
    else errorRuns += 1;

    if (ev.engine === "pg") pgCount += 1;
    else mongoCount += 1;

    const dayKey = ev.createdAt.toISOString().slice(0, 10);
    const dayEntry = dayMap.get(dayKey) ?? { total: 0, success: 0, error: 0 };
    dayEntry.total += 1;
    if (ev.status === "success") dayEntry.success += 1;
    else dayEntry.error += 1;
    dayMap.set(dayKey, dayEntry);

    if (ev.errorCode) {
      errorMap.set(ev.errorCode, (errorMap.get(ev.errorCode) ?? 0) + 1);
    }

    const uEntry = perUserMap.get(ev.userId) ?? { total: 0, success: 0, error: 0 };
    uEntry.total += 1;
    if (ev.status === "success") uEntry.success += 1;
    else uEntry.error += 1;
    perUserMap.set(ev.userId, uEntry);
  }

  const daily = Array.from(dayMap.entries())
    .map(([date, stats]) => ({ date, ...stats }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const errorCodes = Array.from(errorMap.entries())
    .map(([errorCode, count]) => ({ errorCode, count }))
    .sort((a, b) => b.count - a.count);

  const perUser = Array.from(perUserMap.entries())
    .map(([userId, stats]) => {
      const info = userMap.get(userId);
      return {
        userId,
        email: info?.email ?? "deleted-user",
        name: info?.name ?? "Deleted user",
        ...stats,
      };
    })
    .sort((a, b) => b.total - a.total);

  const recentEvents = events.slice(0, 50).map((ev) => ({
    id: ev.id,
    createdAt: ev.createdAt.toISOString(),
    userEmail: userMap.get(ev.userId)?.email ?? "deleted-user",
    engine: ev.engine,
    // Expose only an 8-char hash prefix; never a hostname.
    hostHashPrefix: ev.hostHash.slice(0, 8),
    status: ev.status,
    errorCode: ev.errorCode,
    durationMs: ev.durationMs,
    objectCount: ev.objectCount,
  }));

  return {
    totalRuns: events.length,
    successRuns,
    errorRuns,
    engineSplit: { pg: pgCount, mongo: mongoCount },
    daily,
    errorCodes,
    perUser,
    recentEvents,
  };
}

export async function listAdminAuditLogs(filters?: {
  q?: string;
  actorUserId?: string;
  actorEmail?: string;
  action?: string;
  category?: "auth" | "inspector" | "admin";
  engine?: "postgres" | "mongo";
  status?: "success" | "failed";
  from?: string;
  to?: string;
}): Promise<AdminAuditPage> {
  const users = await db
    .select({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    })
    .from(user);
  const userById = new Map(users.map((u) => [u.id, u]));

  const conditions = [];
  if (filters?.actorUserId) {
    conditions.push(eq(auditLog.actorUserId, filters.actorUserId));
  }
  if (filters?.actorEmail) {
    const query = filters.actorEmail.trim().toLowerCase();
    const matchedIds = users
      .filter(
        (u) =>
          u.email.toLowerCase().includes(query) ||
          u.name.toLowerCase().includes(query)
      )
      .map((u) => u.id);
    if (matchedIds.length === 0) {
      return {
        entries: [],
        loginFailuresCount: 0,
        loginLockoutsCount: 0,
      };
    }
    conditions.push(inArray(auditLog.actorUserId, matchedIds));
  }
  if (filters?.q?.trim()) {
    const query = filters.q.trim().toLowerCase();
    const matchedActorIds = users
      .filter(
        (u) =>
          u.email.toLowerCase().includes(query) ||
          u.name.toLowerCase().includes(query)
      )
      .map((u) => u.id);
    const actionMatch = ilike(auditLog.action, `%${query}%`);
    if (matchedActorIds.length > 0) {
      conditions.push(
        or(
          actionMatch,
          inArray(auditLog.actorUserId, matchedActorIds),
          inArray(auditLog.targetUserId, matchedActorIds)
        )
      );
    } else {
      conditions.push(actionMatch);
    }
  }
  if (filters?.action) {
    conditions.push(ilike(auditLog.action, `%${filters.action.trim()}%`));
  }
  if (filters?.category) {
    conditions.push(ilike(auditLog.action, `${filters.category}.%`));
  }
  if (filters?.engine === "postgres") {
    conditions.push(
      or(
        ilike(auditLog.action, "inspector.postgres%"),
        sql`${auditLog.metadata}->>'engine' IN ('pg', 'postgres')`
      )
    );
  } else if (filters?.engine === "mongo") {
    conditions.push(
      or(
        ilike(auditLog.action, "inspector.mongo%"),
        sql`${auditLog.metadata}->>'engine' = 'mongo'`
      )
    );
  }
  if (filters?.status === "failed") {
    conditions.push(
      or(
        ilike(auditLog.action, "%.failed"),
        ilike(auditLog.action, "%.locked")
      )
    );
  } else if (filters?.status === "success") {
    conditions.push(
      sql`${auditLog.action} NOT LIKE '%.failed' AND ${auditLog.action} NOT LIKE '%.locked'`
    );
  }
  if (filters?.from) {
    const d = new Date(filters.from);
    if (!Number.isNaN(d.getTime())) {
      conditions.push(gte(auditLog.createdAt, d));
    }
  }
  if (filters?.to) {
    const d = new Date(filters.to);
    if (!Number.isNaN(d.getTime())) {
      // Include the entire end date when a YYYY-MM-DD string is provided.
      if (/^\d{4}-\d{2}-\d{2}$/.test(filters.to.trim())) {
        d.setUTCHours(23, 59, 59, 999);
      }
      conditions.push(lte(auditLog.createdAt, d));
    }
  }

  const rows = await db
    .select({
      id: auditLog.id,
      createdAt: auditLog.createdAt,
      actorUserId: auditLog.actorUserId,
      action: auditLog.action,
      targetUserId: auditLog.targetUserId,
      metadata: auditLog.metadata,
      ipHash: auditLog.ipHash,
      userAgentHash: auditLog.userAgentHash,
    })
    .from(auditLog)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(auditLog.createdAt))
    .limit(200);

  const failureCounts = await db
    .select({
      action: auditLog.action,
      count: sql<number>`count(*)::int`,
    })
    .from(auditLog)
    .where(sql`${auditLog.action} IN ('auth.login.failed', 'auth.login.locked')`)
    .groupBy(auditLog.action);

  let loginFailuresCount = 0;
  let loginLockoutsCount = 0;
  for (const row of failureCounts) {
    if (row.action === "auth.login.failed") loginFailuresCount = row.count;
    if (row.action === "auth.login.locked") loginLockoutsCount = row.count;
  }

  return {
    entries: rows.map((r) => {
      const actor = r.actorUserId ? userById.get(r.actorUserId) : undefined;
      const target = r.targetUserId ? userById.get(r.targetUserId) : undefined;
      return {
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        actorUserId: r.actorUserId,
        actorEmail: actor?.email ?? null,
        actorName: actor?.name ?? null,
        actorRole: actor?.role ?? null,
        action: r.action,
        targetUserId: r.targetUserId,
        targetUserEmail: target?.email ?? null,
        targetUserName: target?.name ?? null,
        metadata: r.metadata,
        ipAddress:
          typeof r.metadata?.ip === "string" ? r.metadata.ip : null,
        deviceName:
          typeof r.metadata?.device === "string" ? r.metadata.device : null,
        ipHashPrefix: r.ipHash ? r.ipHash.slice(0, 8) : null,
        userAgentHashPrefix: r.userAgentHash ? r.userAgentHash.slice(0, 8) : null,
      };
    }),
    loginFailuresCount,
    loginLockoutsCount,
  };
}

export async function getAdminControlsState(): Promise<AdminControlsState> {
  const settings = await db
    .select({ key: appSetting.key, value: appSetting.value })
    .from(appSetting);

  let killSwitchEnabled = false;
  let defaultDailyQuota = 50;
  for (const row of settings) {
    if (row.key === "kill_switch" && row.value?.enabled === true) {
      killSwitchEnabled = true;
    }
    if (
      row.key === "default_daily_quota" &&
      typeof row.value?.limit === "number"
    ) {
      defaultDailyQuota = row.value.limit;
    }
  }

  const blockedRows = await db
    .select({
      hostHash: hostBlocklist.hostHash,
      createdAt: hostBlocklist.createdAt,
      createdBy: hostBlocklist.createdBy,
    })
    .from(hostBlocklist)
    .orderBy(desc(hostBlocklist.createdAt));

  return {
    killSwitchEnabled,
    defaultDailyQuota,
    blockedHosts: blockedRows.map((b) => ({
      hostHash: b.hostHash,
      hostHashPrefix: b.hostHash.slice(0, 8),
      createdAt: b.createdAt.toISOString(),
      createdBy: b.createdBy,
    })),
    allowedPgHostSuffixes: [...env.ALLOWED_PG_HOST_SUFFIXES],
    allowedMongoHostSuffixes: [...env.ALLOWED_MONGO_HOST_SUFFIXES],
    allowedPgPorts: [...env.ALLOWED_PG_PORTS],
    allowedMongoPorts: [...env.ALLOWED_MONGO_PORTS],
  };
}

export async function performAdminControlAction(
  ctx: AuditContext,
  input: ControlsActionInput
): Promise<{ ok: true }> {
  switch (input.action) {
    case "set_kill_switch": {
      await db
        .insert(appSetting)
        .values({
          key: "kill_switch",
          value: { enabled: input.enabled },
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: appSetting.key,
          set: { value: { enabled: input.enabled }, updatedAt: new Date() },
        });
      await writeAudit(ctx, "admin.controls.kill_switch", null, {
        enabled: input.enabled,
      });
      return { ok: true };
    }

    case "add_blocked_host": {
      // Hash immediately; never store or log the raw hostname.
      const digest = hashHost(input.hostname);
      await db
        .insert(hostBlocklist)
        .values({
          hostHash: digest,
          createdBy: ctx.actorUserId,
        })
        .onConflictDoNothing();
      await writeAudit(ctx, "admin.controls.block_host", null, {
        hostHashPrefix: digest.slice(0, 8),
      });
      return { ok: true };
    }

    case "remove_blocked_host": {
      await db
        .delete(hostBlocklist)
        .where(eq(hostBlocklist.hostHash, input.hostHash));
      await writeAudit(ctx, "admin.controls.unblock_host", null, {
        hostHashPrefix: input.hostHash.slice(0, 8),
      });
      return { ok: true };
    }

    case "set_default_quota": {
      await db
        .insert(appSetting)
        .values({
          key: "default_daily_quota",
          value: { limit: input.limit },
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: appSetting.key,
          set: { value: { limit: input.limit }, updatedAt: new Date() },
        });
      await writeAudit(ctx, "admin.controls.default_quota", null, {
        limit: input.limit,
      });
      return { ok: true };
    }
  }
}

export async function listOwnSessions(
  userId: string,
  currentSessionId: string
): Promise<ActiveSessionRow[]> {
  const rows = await db
    .select({
      id: session.id,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      expiresAt: session.expiresAt,
    })
    .from(session)
    .where(eq(session.userId, userId))
    .orderBy(desc(session.updatedAt));

  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
    isCurrent: r.id === currentSessionId,
  }));
}

export async function revokeOwnSession(
  ctx: AuditContext,
  sessionId: string
): Promise<{ ok: true }> {
  await db
    .delete(session)
    .where(and(eq(session.id, sessionId), eq(session.userId, ctx.actorUserId)));
  await writeAudit(ctx, "admin.security.revoke_session", ctx.actorUserId);
  return { ok: true };
}

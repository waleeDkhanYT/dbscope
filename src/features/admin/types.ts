export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  banned: boolean;
  twoFactorEnabled: boolean;
  mustChangePassword: boolean;
  dailyIntrospectionLimit: number;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface CreateUserResult {
  user: AdminUserRow;
  temporaryPassword: string;
}

export interface ResetPasswordResult {
  temporaryPassword: string;
}

export interface UsageDayPoint {
  date: string;
  total: number;
  success: number;
  error: number;
}

export interface UsageErrorBreakdown {
  errorCode: string;
  count: number;
}

export interface UsageUserCount {
  userId: string;
  email: string;
  name: string;
  total: number;
  success: number;
  error: number;
}

export interface UsageRecentEvent {
  id: string;
  createdAt: string;
  userEmail: string;
  engine: "pg" | "mongo";
  hostHashPrefix: string;
  status: "success" | "error";
  errorCode: string | null;
  durationMs: number;
  objectCount: number;
}

export interface AdminUsageSummary {
  totalRuns: number;
  successRuns: number;
  errorRuns: number;
  engineSplit: { pg: number; mongo: number };
  daily: UsageDayPoint[];
  errorCodes: UsageErrorBreakdown[];
  perUser: UsageUserCount[];
  recentEvents: UsageRecentEvent[];
}

export interface AdminAuditEntry {
  id: string;
  createdAt: string;
  actorUserId: string | null;
  actorEmail: string | null;
  actorName: string | null;
  actorRole: string | null;
  action: string;
  targetUserId: string | null;
  targetUserEmail: string | null;
  targetUserName: string | null;
  metadata: Record<string, string | number | boolean | null>;
  ipAddress: string | null;
  deviceName: string | null;
  ipHashPrefix: string | null;
  userAgentHashPrefix: string | null;
}

export interface AdminAuditPage {
  entries: AdminAuditEntry[];
  loginFailuresCount: number;
  loginLockoutsCount: number;
}

export interface BlockedHostEntry {
  hostHash: string;
  hostHashPrefix: string;
  createdAt: string;
  createdBy: string;
}

export interface AdminControlsState {
  killSwitchEnabled: boolean;
  defaultDailyQuota: number;
  blockedHosts: BlockedHostEntry[];
  allowedPgHostSuffixes: string[];
  allowedMongoHostSuffixes: string[];
  allowedPgPorts: number[];
  allowedMongoPorts: number[];
}

export interface ActiveSessionRow {
  id: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

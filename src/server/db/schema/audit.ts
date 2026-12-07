import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const engineTypeEnum = pgEnum("engine_type", ["pg", "mongo"]);

export const introspectionStatusEnum = pgEnum("introspection_status", [
  "success",
  "error",
]);

/**
 * Append-only audit log for security and admin events.
 * Must never store target URIs, hostnames, schema contents, or raw IPs.
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    actorUserId: text("actor_user_id"),
    action: text("action").notNull(),
    targetUserId: text("target_user_id"),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .notNull()
      .default({}),
    ipHash: text("ip_hash"),
    userAgentHash: text("user_agent_hash"),
  },
  (table) => [
    index("audit_log_created_at_idx").on(table.createdAt),
    index("audit_log_actor_created_at_idx").on(
      table.actorUserId,
      table.createdAt
    ),
  ]
);

/**
 * Metadata-only record of introspection runs for rate/quota accounting and telemetry.
 */
export const introspectionEvent = pgTable(
  "introspection_event",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    userId: text("user_id").notNull(),
    engine: engineTypeEnum("engine").notNull(),
    hostHash: text("host_hash").notNull(),
    status: introspectionStatusEnum("status").notNull(),
    errorCode: text("error_code"),
    durationMs: integer("duration_ms").notNull(),
    objectCount: integer("object_count").notNull(),
  },
  (table) => [
    index("introspection_event_user_created_at_idx").on(
      table.userId,
      table.createdAt
    ),
    index("introspection_event_created_at_idx").on(table.createdAt),
  ]
);

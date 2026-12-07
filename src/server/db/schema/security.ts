import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const hostBlocklist = pgTable("host_blocklist", {
  hostHash: text("host_hash").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  createdBy: text("created_by").notNull(),
});

export const appSetting = pgTable("app_setting", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

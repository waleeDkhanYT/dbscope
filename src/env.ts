import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const commaSeparatedSuffixes = (defaultValue: string) =>
  z
    .string()
    .default(defaultValue)
    .transform((value) =>
      value
        .split(",")
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean)
    )
    .pipe(z.array(z.string().min(1)).min(1));

const commaSeparatedPorts = (defaultValue: string) =>
  z
    .string()
    .default(defaultValue)
    .transform((value) =>
      value
        .split(",")
        .map((item) => Number.parseInt(item.trim(), 10))
        .filter((port) => Number.isInteger(port) && port >= 1 && port <= 65535)
    )
    .pipe(z.array(z.number().int().min(1).max(65535)).min(1));

export const env = createEnv({
  server: {
    DATABASE_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    SUPER_ADMIN_EMAIL: z.email(),
    SUPER_ADMIN_INITIAL_PASSWORD: z.string().min(16),
    AUDIT_HASH_PEPPER: z.string().min(32),
    UPSTASH_REDIS_REST_URL: z.url(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
    ALLOWED_PG_HOST_SUFFIXES: commaSeparatedSuffixes(
      ".neon.tech,.supabase.co,.pooler.supabase.com"
    ),
    ALLOWED_MONGO_HOST_SUFFIXES: commaSeparatedSuffixes(".mongodb.net"),
    ALLOWED_PG_PORTS: commaSeparatedPorts("5432,6543"),
    ALLOWED_MONGO_PORTS: commaSeparatedPorts("27017"),
    ALLOW_PRIVATE_HOSTS_FOR_DEV: z
      .enum(["true", "false"])
      .default("false")
      .transform(
        (value) => process.env.NODE_ENV !== "production" && value === "true"
      ),
    TWO_FACTOR_ISSUER: z.string().min(1).default("dbscope"),
  },
  client: {},
  experimental__runtimeEnv: {},
  emptyStringAsUndefined: true,
});

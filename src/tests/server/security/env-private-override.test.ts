import { afterEach, describe, expect, it, vi } from "vitest";

const BASE_ENV = {
  DATABASE_URL: "postgresql://u:p@ep-test.us-east-2.aws.neon.tech/db?sslmode=require",
  BETTER_AUTH_SECRET: "0123456789abcdef0123456789abcdef",
  BETTER_AUTH_URL: "http://localhost:3000",
  SUPER_ADMIN_EMAIL: "admin@example.com",
  SUPER_ADMIN_INITIAL_PASSWORD: "super-secure-password-16",
  AUDIT_HASH_PEPPER: "abcdef0123456789abcdef0123456789",
  UPSTASH_REDIS_REST_URL: "https://test.upstash.io",
  UPSTASH_REDIS_REST_TOKEN: "test-token",
};

describe("env ALLOW_PRIVATE_HOSTS_FOR_DEV production lock", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    vi.resetModules();
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete (process.env as Record<string, string | undefined>)[key];
      }
    }
    Object.assign(process.env, originalEnv);
  });

  it("forces ALLOW_PRIVATE_HOSTS_FOR_DEV to false when NODE_ENV is production", async () => {
    vi.resetModules();
    Object.assign(process.env, BASE_ENV, {
      NODE_ENV: "production",
      ALLOW_PRIVATE_HOSTS_FOR_DEV: "true",
    });

    const { env } = await import("@/env");
    expect(env.ALLOW_PRIVATE_HOSTS_FOR_DEV).toBe(false);
    expect(env.ALLOWED_PG_PORTS).toEqual([5432, 6543]);
    expect(env.ALLOWED_MONGO_PORTS).toEqual([27017]);
  });

  it("allows ALLOW_PRIVATE_HOSTS_FOR_DEV=true outside production", async () => {
    vi.resetModules();
    Object.assign(process.env, BASE_ENV, {
      NODE_ENV: "development",
      ALLOW_PRIVATE_HOSTS_FOR_DEV: "true",
      ALLOWED_PG_PORTS: "5432,5433",
      ALLOWED_MONGO_PORTS: "27017,27018",
    });

    const { env } = await import("@/env");
    expect(env.ALLOW_PRIVATE_HOSTS_FOR_DEV).toBe(true);
    expect(env.ALLOWED_PG_PORTS).toEqual([5432, 5433]);
    expect(env.ALLOWED_MONGO_PORTS).toEqual([27017, 27018]);
  });
});

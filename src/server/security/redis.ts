import { Redis } from "@upstash/redis";
import { env } from "@/env";

export const redis = new Redis({
  url: env.UPSTASH_REDIS_REST_URL,
  token: env.UPSTASH_REDIS_REST_TOKEN,
});

export const betterAuthSecondaryStorage = {
  get: async (key: string): Promise<string | null> => {
    const value = await redis.get<string>(key);
    return value ?? null;
  },
  getAndDelete: async (key: string): Promise<string | null> => {
    const value = await redis.getdel<string>(key);
    return value ?? null;
  },
  set: async (key: string, value: string, ttl?: number): Promise<void> => {
    if (typeof ttl === "number" && ttl > 0) {
      await redis.set(key, value, { ex: ttl });
      return;
    }
    await redis.set(key, value);
  },
  delete: async (key: string): Promise<void> => {
    await redis.del(key);
  },
  increment: async (key: string, ttl?: number): Promise<number> => {
    const count = await redis.incr(key);
    if (count === 1 && typeof ttl === "number" && ttl > 0) {
      await redis.expire(key, ttl);
    }
    return count;
  },
};

import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { redis } from "@/server/security/redis";

export type RateLimitProfile = "introspection" | "admin";

export class RateLimitError extends Error {
  public readonly code = "RATE_LIMITED" as const;
  public readonly statusCode: 429 | 503;
  public readonly retryAfterSeconds: number;

  constructor(
    retryAfterSeconds: number,
    statusCode: 429 | 503 = 429,
    message = "Too many requests."
  ) {
    super(message);
    this.name = "RateLimitError";
    this.retryAfterSeconds = Math.max(1, retryAfterSeconds);
    this.statusCode = statusCode;
  }
}

const introspectionUserLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, "1 m"),
  prefix: "dbscope:rl:introspect:user",
});

const introspectionIpLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(30, "1 m"),
  prefix: "dbscope:rl:introspect:ip",
});

const dailyLimiterCache = new Map<number, Ratelimit>();

function getDailyLimiter(dailyLimit: number): Ratelimit {
  const normalized = Math.max(1, Math.floor(dailyLimit));
  let limiter = dailyLimiterCache.get(normalized);
  if (!limiter) {
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.fixedWindow(normalized, "24 h"),
      prefix: "dbscope:rl:introspect:daily",
    });
    dailyLimiterCache.set(normalized, limiter);
  }
  return limiter;
}

const adminUserLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(20, "1 m"),
  prefix: "dbscope:rl:admin:user",
});

const adminIpLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(40, "1 m"),
  prefix: "dbscope:rl:admin:ip",
});

function computeRetryAfter(resetMs: number): number {
  const diff = Math.ceil((resetMs - Date.now()) / 1000);
  return Math.max(1, diff);
}

export async function enforceRateLimit(params: {
  profile: RateLimitProfile;
  userId: string;
  ipHash: string;
  dailyIntrospectionLimit?: number;
}): Promise<void> {
  try {
    if (params.profile === "admin") {
      const [userRes, ipRes] = await Promise.all([
        adminUserLimiter.limit(params.userId),
        adminIpLimiter.limit(params.ipHash),
      ]);
      if (!userRes.success) {
        throw new RateLimitError(computeRetryAfter(userRes.reset));
      }
      if (!ipRes.success) {
        throw new RateLimitError(computeRetryAfter(ipRes.reset));
      }
      return;
    }

    const dailyLimit = Math.max(1, Math.floor(params.dailyIntrospectionLimit ?? 50));
    const [userRes, ipRes, dailyRes] = await Promise.all([
      introspectionUserLimiter.limit(params.userId),
      introspectionIpLimiter.limit(params.ipHash),
      getDailyLimiter(dailyLimit).limit(params.userId),
    ]);

    if (!userRes.success) {
      throw new RateLimitError(computeRetryAfter(userRes.reset));
    }
    if (!ipRes.success) {
      throw new RateLimitError(computeRetryAfter(ipRes.reset));
    }
    if (!dailyRes.success) {
      throw new RateLimitError(computeRetryAfter(dailyRes.reset));
    }
  } catch (err) {
    if (err instanceof RateLimitError) {
      throw err;
    }
    // Fail CLOSED for introspection routes if Redis is unreachable.
    if (params.profile === "introspection") {
      throw new RateLimitError(
        60,
        503,
        "Rate limiting service is unavailable."
      );
    }
  }
}

import { createHmac } from "node:crypto";
import { env } from "@/env";
import { redis } from "@/server/security/redis";

const WINDOW_SECONDS = 10 * 60;
const MAX_ATTEMPTS = 5;
const LOCKOUT_TIERS_SECONDS = [10 * 60, 20 * 60, 60 * 60] as const;

function hashPart(domain: string, value: string): string {
  return createHmac("sha256", env.AUDIT_HASH_PEPPER)
    .update(`${domain}:${value.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 32);
}

function getKeys(ip: string, email: string) {
  const suffix = `${hashPart("ip", ip)}:${hashPart("email", email)}`;
  return {
    failKey: `auth:login:fail:${suffix}`,
    lockKey: `auth:login:lock:${suffix}`,
  };
}

export async function isLoginLocked(
  ip: string,
  email: string
): Promise<boolean> {
  const { lockKey } = getKeys(ip, email);
  const locked = await redis.get<string>(lockKey);
  return locked !== null;
}

export async function recordFailedLogin(
  ip: string,
  email: string
): Promise<void> {
  const { failKey, lockKey } = getKeys(ip, email);
  const attempts = await redis.incr(failKey);
  if (attempts === 1) {
    await redis.expire(failKey, WINDOW_SECONDS);
  }

  if (attempts >= MAX_ATTEMPTS) {
    const tierIndex = Math.min(
      attempts - MAX_ATTEMPTS,
      LOCKOUT_TIERS_SECONDS.length - 1
    );
    const lockSeconds = LOCKOUT_TIERS_SECONDS.at(tierIndex) ?? 3600;
    await redis.set(lockKey, "1", { ex: lockSeconds });
    // Extend failure counter so progressive tiers escalate across lockouts.
    await redis.expire(failKey, lockSeconds + WINDOW_SECONDS);
  }
}

export async function clearFailedLogins(
  ip: string,
  email: string
): Promise<void> {
  const { failKey, lockKey } = getKeys(ip, email);
  await redis.del(failKey, lockKey);
}

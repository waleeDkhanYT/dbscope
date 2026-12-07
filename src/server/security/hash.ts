import "server-only";
import { createHmac } from "node:crypto";
import { env } from "@/env";

const HASH_HEX_LENGTH = 32;

function hmacTruncated(domain: string, value: string): string {
  const normalized = value.trim().toLowerCase();
  return createHmac("sha256", env.AUDIT_HASH_PEPPER)
    .update(`${domain}:${normalized}`)
    .digest("hex")
    .slice(0, HASH_HEX_LENGTH);
}

export function hashHost(hostname: string): string {
  return hmacTruncated("host", hostname);
}

export function hashIp(ipAddress: string): string {
  return hmacTruncated("ip", ipAddress);
}

export function hashUserAgent(userAgent: string): string {
  return hmacTruncated("ua", userAgent);
}

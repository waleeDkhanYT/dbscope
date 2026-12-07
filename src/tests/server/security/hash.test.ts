import { describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({
  env: {
    AUDIT_HASH_PEPPER: "0123456789abcdef0123456789abcdef",
  },
}));

import { hashHost, hashIp, hashUserAgent } from "@/server/security/hash";

describe("security hash utilities", () => {
  it("outputs a 32-char lowercase hex string", () => {
    const digest = hashHost("ep-cool-forest.us-east-2.aws.neon.tech");
    expect(digest).toMatch(/^[0-9a-f]{32}$/);
  });

  it("is deterministic and normalizes case and whitespace", () => {
    expect(hashHost("  DB.Neon.Tech  ")).toBe(hashHost("db.neon.tech"));
    expect(hashIp(" 192.0.2.1 ")).toBe(hashIp("192.0.2.1"));
  });

  it("uses domain separation across host, ip, and user-agent", () => {
    const value = "127.0.0.1";
    const hostDigest = hashHost(value);
    const ipDigest = hashIp(value);
    const uaDigest = hashUserAgent(value);
    expect(new Set([hostDigest, ipDigest, uaDigest]).size).toBe(3);
  });
});

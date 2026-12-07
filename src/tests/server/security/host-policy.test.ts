import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  resolve4Mock,
  resolve6Mock,
  resolveCnameMock,
  resolveSrvMock,
  dbLimitMock,
  envMock,
} = vi.hoisted(() => ({
  resolve4Mock: vi.fn(),
  resolve6Mock: vi.fn(),
  resolveCnameMock: vi.fn(),
  resolveSrvMock: vi.fn(),
  dbLimitMock: vi.fn(),
  envMock: {
    AUDIT_HASH_PEPPER: "0123456789abcdef0123456789abcdef",
    ALLOWED_PG_HOST_SUFFIXES: [".neon.tech"],
    ALLOWED_MONGO_HOST_SUFFIXES: [".mongodb.net"],
    ALLOWED_PG_PORTS: [5432],
    ALLOWED_MONGO_PORTS: [27017],
    ALLOW_PRIVATE_HOSTS_FOR_DEV: false,
  },
}));

vi.mock("node:dns/promises", () => ({
  resolve4: resolve4Mock,
  resolve6: resolve6Mock,
  resolveCname: resolveCnameMock,
  resolveSrv: resolveSrvMock,
}));

vi.mock("@/env", () => ({
  env: envMock,
}));

vi.mock("@/server/db/client", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: dbLimitMock,
        }),
      }),
    }),
  },
}));

import {
  HostPolicyError,
  isPrivateHostOverrideEnabled,
  isPublicIpAddress,
  matchesAllowedSuffix,
  resolveAndValidateHost,
  validateMongoTargets,
} from "@/server/security/ssrf/host-policy";

describe("SSRF host policy", () => {
  beforeEach(() => {
    resolve4Mock.mockReset();
    resolve6Mock.mockReset();
    resolveCnameMock.mockReset();
    resolveCnameMock.mockRejectedValue(Object.assign(new Error("ENODATA"), { code: "ENODATA" }));
    resolveSrvMock.mockReset();
    dbLimitMock.mockReset();
    dbLimitMock.mockResolvedValue([]);
  });

  it("enforces whole-label suffix matching", () => {
    expect(matchesAllowedSuffix("ep-1.us-east-2.aws.neon.tech", [".neon.tech"])).toBe(true);
    expect(matchesAllowedSuffix("EP-1.NEON.TECH", [".neon.tech"])).toBe(true);
    expect(matchesAllowedSuffix("evil-neon.tech", [".neon.tech"])).toBe(false);
    expect(matchesAllowedSuffix("neon.tech.evil.com", [".neon.tech"])).toBe(false);
    expect(matchesAllowedSuffix("127.0.0.1", [".neon.tech"])).toBe(false);
  });

  const disallowedIps: ReadonlyArray<[string, string]> = [
    ["loopback v4", "127.0.0.1"],
    ["RFC1918 10/8", "10.0.0.1"],
    ["RFC1918 172.16/12", "172.16.5.4"],
    ["RFC1918 192.168/16", "192.168.1.1"],
    ["cloud metadata link-local", "169.254.169.254"],
    ["CGNAT 100.64/10", "100.64.0.1"],
    ["unspecified", "0.0.0.0"],
    ["multicast", "224.0.0.1"],
    ["IPv6 loopback", "::1"],
    ["IPv4-mapped loopback", "::ffff:127.0.0.1"],
    ["IPv4-mapped metadata", "::ffff:169.254.169.254"],
    ["IPv6 link-local", "fe80::1"],
    ["IPv6 unique-local", "fc00::1"],
    ["IPv6 unique-local fd00", "fd12:3456::1"],
  ];

  it.each(disallowedIps)("rejects non-public IP (%s: %s)", (_label, ip) => {
    expect(isPublicIpAddress(ip)).toBe(false);
  });

  it("allows genuine public unicast IPs", () => {
    expect(isPublicIpAddress("3.14.15.92")).toBe(true);
    expect(isPublicIpAddress("2606:4700:4700::1111")).toBe(true);
  });

  it("rejects DNS result containing one private address among public ones", async () => {
    resolve4Mock.mockResolvedValue(["3.14.15.92", "10.0.0.8"]);
    resolve6Mock.mockResolvedValue([]);

    await expect(
      resolveAndValidateHost("ep.neon.tech", [".neon.tech"], 5432, [5432])
    ).rejects.toMatchObject({
      name: "HostPolicyError",
      code: "HOST_NOT_ALLOWED",
    });
  });

  it("returns validated public addresses for DNS pinning", async () => {
    resolve4Mock.mockResolvedValue(["3.14.15.92"]);
    resolve6Mock.mockResolvedValue(["2606:4700:4700::1111"]);

    const addrs = await resolveAndValidateHost(
      "ep.neon.tech",
      [".neon.tech"],
      5432,
      [5432]
    );
    expect(addrs).toEqual([
      { address: "3.14.15.92", family: 4 },
      { address: "2606:4700:4700::1111", family: 6 },
    ]);
  });

  it("rejects non-allowlisted ports", async () => {
    await expect(
      resolveAndValidateHost("ep.neon.tech", [".neon.tech"], 5433, [5432])
    ).rejects.toBeInstanceOf(HostPolicyError);
  });

  it("validates Mongo SRV target records against suffix and IP policy", async () => {
    resolveSrvMock.mockResolvedValue([
      { name: "shard-00.abc.mongodb.net.", port: 27017, priority: 0, weight: 0 },
    ]);
    resolve4Mock.mockResolvedValue(["52.10.20.30"]);
    resolve6Mock.mockResolvedValue([]);

    const map = await validateMongoTargets(true, [
      { host: "cluster0.abc.mongodb.net", port: 27017 },
    ]);
    expect(map.get("shard-00.abc.mongodb.net")).toEqual([
      { address: "52.10.20.30", family: 4 },
    ]);
  });

  it("rejects DNS CNAME pointing to internal domain", async () => {
    resolveCnameMock.mockResolvedValue(["metadata.google.internal."]);
    resolve4Mock.mockResolvedValue(["3.14.15.92"]);
    resolve6Mock.mockResolvedValue([]);

    await expect(
      resolveAndValidateHost("ep.neon.tech", [".neon.tech"], 5432, [5432])
    ).rejects.toMatchObject({ code: "HOST_NOT_ALLOWED" });
  });

  it("rejects Mongo SRV pointing to private IP or disallowed suffix", async () => {
    resolveSrvMock.mockResolvedValue([
      { name: "evil.example.com.", port: 27017, priority: 0, weight: 0 },
    ]);
    await expect(
      validateMongoTargets(true, [
        { host: "cluster0.abc.mongodb.net", port: 27017 },
      ])
    ).rejects.toMatchObject({ code: "HOST_NOT_ALLOWED" });

    resolveSrvMock.mockResolvedValue([
      { name: "shard-00.abc.mongodb.net.", port: 27017, priority: 0, weight: 0 },
    ]);
    resolve4Mock.mockResolvedValue(["10.0.0.5"]);
    resolve6Mock.mockResolvedValue([]);
    await expect(
      validateMongoTargets(true, [
        { host: "cluster0.abc.mongodb.net", port: 27017 },
      ])
    ).rejects.toMatchObject({ code: "HOST_NOT_ALLOWED" });
  });

  it("hard-disables ALLOW_PRIVATE_HOSTS_FOR_DEV when NODE_ENV=production", () => {
    const originalNodeEnv = process.env.NODE_ENV;
    envMock.ALLOW_PRIVATE_HOSTS_FOR_DEV = true;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV =
        "production";
      expect(isPrivateHostOverrideEnabled()).toBe(false);

      (process.env as Record<string, string | undefined>).NODE_ENV =
        "development";
      expect(isPrivateHostOverrideEnabled()).toBe(true);
    } finally {
      envMock.ALLOW_PRIVATE_HOSTS_FOR_DEV = false;
      (process.env as Record<string, string | undefined>).NODE_ENV =
        originalNodeEnv;
    }
  });
});

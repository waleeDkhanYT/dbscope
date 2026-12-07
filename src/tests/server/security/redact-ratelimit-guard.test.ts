import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const {
  assertSameOriginMock,
  requireReadyUserMock,
  enforceRateLimitMock,
  assertKillSwitchMock,
  auditInsertMock,
} = vi.hoisted(() => ({
  assertSameOriginMock: vi.fn(),
  requireReadyUserMock: vi.fn(),
  enforceRateLimitMock: vi.fn(),
  assertKillSwitchMock: vi.fn(),
  auditInsertMock: vi.fn(),
}));

vi.mock("@/env", () => ({
  env: {
    AUDIT_HASH_PEPPER: "0123456789abcdef0123456789abcdef",
    BETTER_AUTH_URL: "https://dbscope.example.com",
  },
}));

vi.mock("@/server/security/origin", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/security/origin")>();
  return {
    ...actual,
    assertSameOrigin: assertSameOriginMock,
  };
});

vi.mock("@/server/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/auth")>();
  return {
    ...actual,
    requireReadyUser: requireReadyUserMock,
  };
});

vi.mock("@/server/security/ratelimit", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/security/ratelimit")>();
  return {
    ...actual,
    enforceRateLimit: enforceRateLimitMock,
  };
});

vi.mock("@/server/security/ssrf/host-policy", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/security/ssrf/host-policy")>();
  return {
    ...actual,
    assertKillSwitchDisabled: assertKillSwitchMock,
  };
});

vi.mock("@/server/db/client", () => ({
  db: {
    insert: () => ({
      values: auditInsertMock,
    }),
  },
}));

import { redactSecrets, toErrorCode } from "@/server/security/redact";
import { RateLimitError } from "@/server/security/ratelimit";
import { secureRoute } from "@/server/security/request-guard";
import { UriValidationError } from "@/server/security/uri/common";

describe("redactSecrets and toErrorCode", () => {
  it("strips URIs, userinfo credentials, and exact password hints", () => {
    const raw =
      "Failed connecting to postgres://alice:MyS3cr3t%21@ep.neon.tech:5432/db with Bearer tok_12345 and password=MyS3cr3t!";
    const redacted = redactSecrets(raw, {
      password: "MyS3cr3t!",
      username: "alice",
      host: "ep.neon.tech",
    });

    expect(redacted).not.toContain("MyS3cr3t!");
    expect(redacted).not.toContain("MyS3cr3t%21");
    expect(redacted).not.toContain("alice");
    expect(redacted).not.toContain("ep.neon.tech");
    expect(redacted).not.toContain("tok_12345");
  });

  it("maps driver and security errors to closed coarse enum", () => {
    expect(toErrorCode(new UriValidationError("bad"))).toBe("INVALID_URI");
    expect(toErrorCode(Object.assign(new Error("auth"), { code: "28P01" }))).toBe(
      "AUTH_FAILED"
    );
    expect(toErrorCode(Object.assign(new Error("perm"), { code: "42501" }))).toBe(
      "PERMISSION_DENIED"
    );
    expect(toErrorCode(Object.assign(new Error("stmt"), { code: "57014" }))).toBe(
      "TIMEOUT"
    );
    expect(
      toErrorCode(Object.assign(new Error("cert"), { code: "CERT_HAS_EXPIRED" }))
    ).toBe("TLS_FAILED");
    expect(toErrorCode(new Error("something unexpected"))).toBe("UNKNOWN");
  });
});

describe("secureRoute", () => {
  beforeEach(() => {
    assertSameOriginMock.mockReset();
    requireReadyUserMock.mockReset();
    enforceRateLimitMock.mockReset();
    assertKillSwitchMock.mockReset();
    auditInsertMock.mockReset();

    requireReadyUserMock.mockResolvedValue({
      user: {
        id: "u_1",
        role: "user",
        dailyIntrospectionLimit: 50,
      },
      session: { id: "s_1" },
    });
  });

  const route = secureRoute({
    roles: ["user", "super_admin"],
    schema: z.object({ uri: z.string().min(1) }).strict(),
    rateLimit: "introspection",
    handler: async ({ input }) => ({ ok: true, len: input.uri.length }),
  });

  it("rejects payloads larger than 8 KB with 413 TOO_LARGE and no-store", async () => {
    const oversized = JSON.stringify({ uri: "a".repeat(9000) });
    const req = new Request("https://dbscope.example.com/api/inspect", {
      method: "POST",
      body: oversized,
    });

    const res = await route(req);
    expect(res.status).toBe(413);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = (await res.json()) as { error: string };
    expect(json.error).toBe("TOO_LARGE");
  });

  it("returns 429 with Retry-After when rate limited", async () => {
    enforceRateLimitMock.mockRejectedValue(new RateLimitError(42));
    const req = new Request("https://dbscope.example.com/api/inspect", {
      method: "POST",
      body: JSON.stringify({ uri: "postgres://u:p@ep.neon.tech/db" }),
    });

    const res = await route(req);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("42");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("never leaks raw driver error messages in responses", async () => {
    const secret = "TopSecretDriverLeak999";
    const failingRoute = secureRoute({
      roles: ["user"],
      schema: z.object({ uri: z.string() }).strict(),
      rateLimit: "introspection",
      handler: async () => {
        throw new Error(`FATAL: password authentication failed for ${secret}`);
      },
    });

    const req = new Request("https://dbscope.example.com/api/inspect", {
      method: "POST",
      body: JSON.stringify({ uri: "x" }),
    });
    const res = await failingRoute(req);
    const bodyText = await res.text();
    expect(bodyText).not.toContain(secret);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({
  env: {
    BETTER_AUTH_URL: "https://dbscope.example.com",
  },
}));

import {
  assertSameOrigin,
  isSameOriginRequest,
  OriginValidationError,
} from "@/server/security/origin";

describe("origin CSRF check", () => {
  it("allows matching Origin header", () => {
    const req = new Request("https://dbscope.example.com/api/auth/sign-in", {
      method: "POST",
      headers: { origin: "https://dbscope.example.com" },
    });
    expect(isSameOriginRequest(req)).toBe(true);
    expect(() => assertSameOrigin(req)).not.toThrow();
  });

  it("allows matching Referer when Origin is absent", () => {
    const req = new Request("https://dbscope.example.com/api/auth/sign-in", {
      method: "POST",
      headers: { referer: "https://dbscope.example.com/login" },
    });
    expect(isSameOriginRequest(req)).toBe(true);
  });

  it("rejects mismatched Origin or Referer", () => {
    const badOrigin = new Request("https://dbscope.example.com/api/test", {
      method: "POST",
      headers: { origin: "https://evil.example.com" },
    });
    expect(isSameOriginRequest(badOrigin)).toBe(false);
    expect(() => assertSameOrigin(badOrigin)).toThrow(OriginValidationError);

    const badReferer = new Request("https://dbscope.example.com/api/test", {
      method: "POST",
      headers: { referer: "https://evil.example.com/attack" },
    });
    expect(isSameOriginRequest(badReferer)).toBe(false);
  });

  it("fails closed when both Origin and Referer are missing or invalid", () => {
    const missing = new Request("https://dbscope.example.com/api/test", {
      method: "POST",
    });
    expect(isSameOriginRequest(missing)).toBe(false);

    const malformed = new Request("https://dbscope.example.com/api/test", {
      method: "POST",
      headers: { origin: "not-a-url" },
    });
    expect(isSameOriginRequest(malformed)).toBe(false);
  });
});

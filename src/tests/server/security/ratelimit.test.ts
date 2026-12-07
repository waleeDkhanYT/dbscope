import { beforeEach, describe, expect, it, vi } from "vitest";

const { limitCalls, fixedWindowCalls } = vi.hoisted(() => ({
  limitCalls: [] as Array<{ prefix: string; id: string; options: unknown }>,
  fixedWindowCalls: [] as Array<{ tokens: number; window: string }>,
}));

vi.mock("@/server/security/redis", () => ({
  redis: {},
}));

vi.mock("@upstash/ratelimit", () => {
  class MockRatelimit {
    private readonly prefix: string;

    constructor(config: { prefix: string }) {
      this.prefix = config.prefix;
    }

    static slidingWindow(tokens: number, window: string) {
      return { type: "sliding", tokens, window };
    }

    static fixedWindow(tokens: number, window: string) {
      fixedWindowCalls.push({ tokens, window });
      return { type: "fixed", tokens, window };
    }

    async limit(id: string, options?: unknown) {
      limitCalls.push({ prefix: this.prefix, id, options });
      return {
        success: true,
        limit: 50,
        remaining: 49,
        reset: Date.now() + 60_000,
        pending: Promise.resolve(),
      };
    }
  }

  return { Ratelimit: MockRatelimit };
});

import { enforceRateLimit } from "@/server/security/ratelimit";

describe("enforceRateLimit", () => {
  beforeEach(() => {
    limitCalls.length = 0;
  });

  it("calls daily limiter with default increment (no rate weight) and custom daily limit", async () => {
    await enforceRateLimit({
      profile: "introspection",
      userId: "user-123",
      ipHash: "ip-abc",
      dailyIntrospectionLimit: 75,
    });

    const dailyCall = limitCalls.find(
      (c) => c.prefix === "dbscope:rl:introspect:daily"
    );
    expect(dailyCall).toBeDefined();
    expect(dailyCall?.id).toBe("user-123");
    // Passing { rate: dailyLimit } to @upstash/ratelimit increments the counter
    // by `dailyLimit` per request instead of 1; options must remain undefined.
    expect(dailyCall?.options).toBeUndefined();

    expect(
      fixedWindowCalls.some((c) => c.tokens === 75 && c.window === "24 h")
    ).toBe(true);
  });
});

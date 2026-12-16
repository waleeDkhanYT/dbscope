import { describe, expect, it } from "vitest";
import { buildClientConfig } from "@/features/inspector/postgres/connect";

describe("postgres connector IP pinning and TLS fail-closed config", () => {
  it("pins TCP host to validated IP while enforcing TLS SNI and rejectUnauthorized=true", () => {
    const cfg = buildClientConfig(
      {
        engine: "postgres",
        host: "ep-cool.us-east-2.aws.neon.tech",
        port: 5432,
        database: "appdb",
        user: "readonly",
        password: "secret",
        sslmode: "verify-full",
        rejectUnauthorized: true,
        connectTimeoutSeconds: 10,
      },
      { address: "3.14.15.92", family: 4 },
      8000
    );

    expect(cfg.host).toBe("3.14.15.92");
    expect(cfg.ssl).toEqual({
      rejectUnauthorized: true,
      servername: "ep-cool.us-east-2.aws.neon.tech",
    });
    expect(cfg.options).toBe("-c default_transaction_read_only=on");
    expect(cfg.application_name).toBe("dbscope");
    expect(cfg.statement_timeout).toBe(10000);
    expect(cfg.query_timeout).toBe(12000);
    expect(cfg.idle_in_transaction_session_timeout).toBe(5000);
  });

  it("omits startup options for Supavisor transaction pooler port 6543 while preserving TLS SNI", () => {
    const cfg = buildClientConfig(
      {
        engine: "postgres",
        host: "aws-0-us-east-1.pooler.supabase.com",
        port: 6543,
        database: "postgres",
        user: "dbscope_readonly.projref123",
        password: "secret",
        sslmode: "require",
        rejectUnauthorized: true,
        connectTimeoutSeconds: 10,
      },
      { address: "44.200.10.20", family: 4 },
      8000
    );

    expect(cfg.host).toBe("44.200.10.20");
    expect(cfg.port).toBe(6543);
    expect(cfg.user).toBe("dbscope_readonly.projref123");
    expect(cfg.ssl).toEqual({
      rejectUnauthorized: true,
      servername: "aws-0-us-east-1.pooler.supabase.com",
    });
    expect(cfg.options).toBeUndefined();
  });
});

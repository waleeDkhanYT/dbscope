import { describe, expect, it } from "vitest";
import { UriValidationError } from "@/server/security/uri/common";
import { parseMongoUri } from "@/server/security/uri/parse-mongo";
import { parsePostgresUri } from "@/server/security/uri/parse-postgres";

const SECRET_PASSWORD = "SuperSecret_Pass#2026!";

describe("parsePostgresUri", () => {
  it("parses a valid Neon PostgreSQL URI into a normalized config object", () => {
    const cfg = parsePostgresUri(
      `postgresql://app_user:${encodeURIComponent(SECRET_PASSWORD)}@EP-COOL.US-EAST-2.AWS.NEON.TECH:5432/dbscope?sslmode=require&connect_timeout=30&application_name=custom`
    );

    expect(cfg).toEqual({
      engine: "postgres",
      host: "ep-cool.us-east-2.aws.neon.tech",
      port: 5432,
      database: "dbscope",
      user: "app_user",
      password: SECRET_PASSWORD,
      sslmode: "require",
      rejectUnauthorized: true,
      connectTimeoutSeconds: 10,
    });
  });

  it("parses Supabase direct and Supavisor pooler URIs with dotted project-ref usernames", () => {
    const poolerCfg = parsePostgresUri(
      `postgresql://dbscope_readonly.abcdefghijklmnop:${encodeURIComponent(SECRET_PASSWORD)}@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require`
    );

    expect(poolerCfg).toEqual({
      engine: "postgres",
      host: "aws-0-us-east-1.pooler.supabase.com",
      port: 6543,
      database: "postgres",
      user: "dbscope_readonly.abcdefghijklmnop",
      password: SECRET_PASSWORD,
      sslmode: "require",
      rejectUnauthorized: true,
      connectTimeoutSeconds: 10,
    });

    const directCfg = parsePostgresUri(
      `postgresql://postgres:${encodeURIComponent(SECRET_PASSWORD)}@db.abcdefghijklmnop.supabase.co:5432/postgres`
    );

    expect(directCfg.host).toBe("db.abcdefghijklmnop.supabase.co");
    expect(directCfg.port).toBe(5432);
  });

  const pgAttackVectors: ReadonlyArray<[string, string]> = [
    ["http-style userinfo without password", "postgres://a@evil.com/db"],
    [
      "userinfo spoofing neon host before metadata IP",
      `postgres://x.neon.tech:${SECRET_PASSWORD}@169.254.169.254/db`,
    ],
    [
      "double @ in authority",
      `postgres://user:${SECRET_PASSWORD}@a@ep.neon.tech/db`,
    ],
    [
      "decimal IP literal",
      `postgres://user:${SECRET_PASSWORD}@2130706433/db`,
    ],
    [
      "hex IP literal",
      `postgres://user:${SECRET_PASSWORD}@0x7f000001/db`,
    ],
    [
      "octal IP literal",
      `postgres://user:${SECRET_PASSWORD}@0177.0.0.1/db`,
    ],
    [
      "IPv6 loopback",
      `postgres://user:${SECRET_PASSWORD}@[::1]:5432/db`,
    ],
    [
      "IPv4-mapped IPv6 loopback",
      `postgres://user:${SECRET_PASSWORD}@[::ffff:127.0.0.1]:5432/db`,
    ],
    [
      "IPv6 zone ID",
      `postgres://user:${SECRET_PASSWORD}@[fe80::1%25eth0]:5432/db`,
    ],
    [
      "IDNA punycode label",
      `postgres://user:${SECRET_PASSWORD}@xn--n3h.neon.tech:5432/db`,
    ],
    ["localhost", `postgres://user:${SECRET_PASSWORD}@localhost:5432/db`],
    [
      "trailing dot",
      `postgres://user:${SECRET_PASSWORD}@ep.neon.tech.:5432/db`,
    ],
    [
      "unicode lookalike host (Cyrillic e)",
      `postgres://user:${SECRET_PASSWORD}@ep.n\u0435on.tech:5432/db`,
    ],
    [
      "percent-encoded host",
      `postgres://user:${SECRET_PASSWORD}@ep%2eneon.tech:5432/db`,
    ],
    [
      "percent-encoded unix socket host",
      `postgres://user:${SECRET_PASSWORD}@%2fvar%2frun%2fpostgresql/db`,
    ],
    [
      "multi-host list",
      `postgres://user:${SECRET_PASSWORD}@ep1.neon.tech,ep2.neon.tech:5432/db`,
    ],
    [
      "sslrootcert param",
      `postgres://user:${SECRET_PASSWORD}@ep.neon.tech/db?sslrootcert=/etc/passwd`,
    ],
    [
      "host query param",
      `postgres://user:${SECRET_PASSWORD}@ep.neon.tech/db?host=/var/run/postgresql`,
    ],
    [
      "options query param",
      `postgres://user:${SECRET_PASSWORD}@ep.neon.tech/db?options=-cstatement_timeout=0`,
    ],
    [
      "sslmode=disable",
      `postgres://user:${SECRET_PASSWORD}@ep.neon.tech/db?sslmode=disable`,
    ],
    [
      "sslmode=prefer",
      `postgres://user:${SECRET_PASSWORD}@ep.neon.tech/db?sslmode=prefer`,
    ],
    [
      "CR/LF injection",
      `postgres://user:${SECRET_PASSWORD}@ep.neon.tech/db\r\nX-Injected: 1`,
    ],
    [
      "oversized URI (> 2048)",
      `postgres://user:${SECRET_PASSWORD}@ep.neon.tech/${"a".repeat(2050)}`,
    ],
  ];

  it.each(pgAttackVectors)("rejects %s without leaking password", (_label, uri) => {
    let caught: unknown;
    try {
      parsePostgresUri(uri);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(UriValidationError);
    expect((caught as Error).message).not.toContain(SECRET_PASSWORD);
  });
});

describe("parseMongoUri", () => {
  it("parses a valid mongodb+srv URI and forces tls=true", () => {
    const cfg = parseMongoUri(
      `mongodb+srv://reader:${encodeURIComponent(SECRET_PASSWORD)}@CLUSTER0.ABC12.MONGODB.NET/sample?retryWrites=true&w=majority&readPreference=secondaryPreferred`
    );

    expect(cfg).toEqual({
      engine: "mongo",
      srv: true,
      hosts: [{ host: "cluster0.abc12.mongodb.net", port: 27017 }],
      user: "reader",
      password: SECRET_PASSWORD,
      database: "sample",
      tls: true,
      retryWrites: true,
      w: "majority",
      readPreference: "secondaryPreferred",
    });
  });

  const mongoAttackVectors: ReadonlyArray<[string, string]> = [
    [
      "tlsCAFile",
      `mongodb+srv://u:${SECRET_PASSWORD}@c.mongodb.net/db?tlsCAFile=/etc/passwd`,
    ],
    [
      "proxyHost",
      `mongodb+srv://u:${SECRET_PASSWORD}@c.mongodb.net/db?proxyHost=127.0.0.1`,
    ],
    [
      "tlsInsecure=true",
      `mongodb+srv://u:${SECRET_PASSWORD}@c.mongodb.net/db?tlsInsecure=true`,
    ],
    [
      "tlsAllowInvalidCertificates=true",
      `mongodb+srv://u:${SECRET_PASSWORD}@c.mongodb.net/db?tlsAllowInvalidCertificates=true`,
    ],
    [
      "tls=false",
      `mongodb+srv://u:${SECRET_PASSWORD}@c.mongodb.net/db?tls=false`,
    ],
    [
      "ssl=false",
      `mongodb+srv://u:${SECRET_PASSWORD}@c.mongodb.net/db?ssl=false`,
    ],
    [
      "srvServiceName",
      `mongodb+srv://u:${SECRET_PASSWORD}@c.mongodb.net/db?srvServiceName=evil`,
    ],
    [
      "directConnection",
      `mongodb://u:${SECRET_PASSWORD}@c.mongodb.net:27017/db?directConnection=true`,
    ],
    [
      "more than 5 hosts",
      `mongodb://u:${SECRET_PASSWORD}@a.mongodb.net,b.mongodb.net,c.mongodb.net,d.mongodb.net,e.mongodb.net,f.mongodb.net/db`,
    ],
    [
      "port on mongodb+srv",
      `mongodb+srv://u:${SECRET_PASSWORD}@c.mongodb.net:27017/db`,
    ],
  ];

  it.each(mongoAttackVectors)("rejects %s without leaking password", (_label, uri) => {
    let caught: unknown;
    try {
      parseMongoUri(uri);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(UriValidationError);
    expect((caught as Error).message).not.toContain(SECRET_PASSWORD);
  });
});

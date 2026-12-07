import "server-only";
import {
  assertBasicUriSafety,
  decodeCredentialPart,
  extractRawAuthority,
  parseStrictPort,
  UriValidationError,
  validateRawHostname,
} from "./common";

const ALLOWED_SSL_MODES = new Set(["require", "verify-full", "verify-ca"]);
const ALLOWED_CHANNEL_BINDING = new Set(["require", "prefer", "disable"]);
const ALLOWED_QUERY_KEYS = new Set([
  "sslmode",
  "channel_binding",
  "connect_timeout",
  "application_name",
]);

export interface ParsedPostgresConfig {
  engine: "postgres";
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  sslmode: "require" | "verify-full" | "verify-ca" | "disable";
  rejectUnauthorized: boolean;
  connectTimeoutSeconds: number;
  channelBinding?: "require" | "prefer" | "disable";
}

export interface ParsePostgresOptions {
  allowLocalDev?: boolean;
}

export function parsePostgresUri(
  rawUri: string,
  options?: ParsePostgresOptions
): ParsedPostgresConfig {
  const allowLocalDev = options?.allowLocalDev === true;
  assertBasicUriSafety(rawUri);
  const { scheme, hostPortPart } = extractRawAuthority(rawUri);

  if (scheme !== "postgres" && scheme !== "postgresql") {
    throw new UriValidationError("PostgreSQL URI scheme must be postgres:// or postgresql://.");
  }

  if (hostPortPart.includes(",")) {
    throw new UriValidationError("Multi-host PostgreSQL URIs are not allowed.");
  }

  const colonIdx = hostPortPart.lastIndexOf(":");
  const rawHost =
    colonIdx === -1 ? hostPortPart : hostPortPart.slice(0, colonIdx);
  const rawPort = colonIdx === -1 ? "" : hostPortPart.slice(colonIdx + 1);

  if (rawHost.startsWith("/") || rawHost.toLowerCase().includes("%2f")) {
    throw new UriValidationError("Unix socket hosts are not allowed.");
  }

  const host =
    allowLocalDev && rawHost.toLowerCase() === "localhost"
      ? "localhost"
      : validateRawHostname(rawHost);
  const port = parseStrictPort(rawPort, 5432);

  let parsed: URL;
  try {
    parsed = new URL(rawUri);
  } catch {
    throw new UriValidationError("PostgreSQL URI could not be parsed.");
  }

  if (!parsed.username || !parsed.password) {
    throw new UriValidationError("Database user and password are required.");
  }
  const user = decodeCredentialPart(parsed.username, "user");
  const password = decodeCredentialPart(parsed.password, "password");

  const rawPath = parsed.pathname.replace(/^\/+/, "");
  if (!rawPath || rawPath.includes("/")) {
    throw new UriValidationError("Database name is required.");
  }
  const database = decodeCredentialPart(rawPath, "name");

  let sslmode: "require" | "verify-full" | "verify-ca" | "disable" =
    "verify-full";
  let connectTimeoutSeconds = 10;
  let channelBinding: "require" | "prefer" | "disable" | undefined;

  for (const [key, value] of parsed.searchParams.entries()) {
    if (!ALLOWED_QUERY_KEYS.has(key)) {
      throw new UriValidationError(`Query parameter "${key}" is not allowed.`);
    }
    if (key === "sslmode") {
      const normalized = value.toLowerCase();
      if (allowLocalDev && normalized === "disable") {
        sslmode = "disable";
      } else if (ALLOWED_SSL_MODES.has(normalized)) {
        sslmode = normalized as "require" | "verify-full" | "verify-ca";
      } else {
        throw new UriValidationError("Unsupported sslmode value.");
      }
    } else if (key === "channel_binding") {
      const normalized = value.toLowerCase();
      if (!ALLOWED_CHANNEL_BINDING.has(normalized)) {
        throw new UriValidationError("Unsupported channel_binding value.");
      }
      channelBinding = normalized as "require" | "prefer" | "disable";
    } else if (key === "connect_timeout") {
      if (!/^\d+$/.test(value)) {
        throw new UriValidationError("Invalid connect_timeout value.");
      }
      const n = Number.parseInt(value, 10);
      connectTimeoutSeconds = Math.max(1, Math.min(n, 10));
    }
    // application_name is intentionally ignored/overridden by the connector.
  }

  return {
    engine: "postgres",
    host,
    port,
    database,
    user,
    password,
    sslmode,
    rejectUnauthorized: sslmode !== "disable",
    connectTimeoutSeconds,
    ...(channelBinding ? { channelBinding } : {}),
  };
}

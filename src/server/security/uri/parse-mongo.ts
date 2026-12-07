import "server-only";
import {
  assertBasicUriSafety,
  decodeCredentialPart,
  extractRawAuthority,
  parseStrictPort,
  UriValidationError,
  validateRawHostname,
} from "./common";

const MAX_MONGO_HOSTS = 5;

const ALLOWED_READ_PREFERENCES = new Set([
  "primary",
  "primaryPreferred",
  "secondaryPreferred",
]);

const ALLOWED_QUERY_KEYS = new Set([
  "authSource",
  "replicaSet",
  "appName",
  "retryWrites",
  "w",
  "readPreference",
  "tls",
  "ssl",
]);

export interface MongoHostEntry {
  host: string;
  port: number;
}

export interface ParsedMongoConfig {
  engine: "mongo";
  srv: boolean;
  hosts: MongoHostEntry[];
  user: string;
  password: string;
  database?: string;
  tls: true;
  authSource?: string;
  replicaSet?: string;
  appName?: string;
  retryWrites?: boolean;
  w?: string;
  readPreference?: "primary" | "primaryPreferred" | "secondaryPreferred";
}

export function parseMongoUri(rawUri: string): ParsedMongoConfig {
  assertBasicUriSafety(rawUri);
  const { scheme, hostPortPart } = extractRawAuthority(rawUri);

  if (scheme !== "mongodb" && scheme !== "mongodb+srv") {
    throw new UriValidationError(
      "MongoDB URI scheme must be mongodb:// or mongodb+srv://."
    );
  }

  const srv = scheme === "mongodb+srv";
  const rawHostEntries = hostPortPart.split(",");

  if (srv && rawHostEntries.length !== 1) {
    throw new UriValidationError(
      "mongodb+srv:// URIs must specify exactly one host."
    );
  }
  if (rawHostEntries.length === 0 || rawHostEntries.length > MAX_MONGO_HOSTS) {
    throw new UriValidationError(
      `MongoDB URI must specify between 1 and ${MAX_MONGO_HOSTS} hosts.`
    );
  }

  const hosts: MongoHostEntry[] = rawHostEntries.map((entry) => {
    const colonIdx = entry.lastIndexOf(":");
    const rawHost = colonIdx === -1 ? entry : entry.slice(0, colonIdx);
    const rawPort = colonIdx === -1 ? "" : entry.slice(colonIdx + 1);

    if (srv && rawPort) {
      throw new UriValidationError(
        "mongodb+srv:// URIs must not specify a port."
      );
    }

    return {
      host: validateRawHostname(rawHost),
      port: parseStrictPort(rawPort, 27017),
    };
  });

  // Replace multi-host authority with first validated host for safe WHATWG URL query/userinfo parsing.
  const firstHost = hosts[0];
  if (!firstHost) {
    throw new UriValidationError("MongoDB host is required.");
  }

  let parsed: URL;
  try {
    // Normalize scheme to https:// for strict WHATWG URL parsing of userinfo/path/query.
    const schemeEnd = rawUri.indexOf("://");
    const afterScheme = rawUri.slice(schemeEnd + 3);
    const slashIdx = afterScheme.indexOf("/");
    const queryIdx = afterScheme.indexOf("?");
    let suffixStart = afterScheme.length;
    if (slashIdx !== -1) suffixStart = Math.min(suffixStart, slashIdx);
    if (queryIdx !== -1) suffixStart = Math.min(suffixStart, queryIdx);
    const suffix = afterScheme.slice(suffixStart);
    const { userinfo } = extractRawAuthority(rawUri);
    const normalizedForUrl = userinfo
      ? `https://${userinfo}@${firstHost.host}${suffix}`
      : `https://${firstHost.host}${suffix}`;
    parsed = new URL(normalizedForUrl);
  } catch {
    throw new UriValidationError("MongoDB URI could not be parsed.");
  }

  if (!parsed.username || !parsed.password) {
    throw new UriValidationError("Database user and password are required.");
  }
  const user = decodeCredentialPart(parsed.username, "user");
  const password = decodeCredentialPart(parsed.password, "password");

  const rawPath = parsed.pathname.replace(/^\/+/, "");
  if (rawPath.includes("/")) {
    throw new UriValidationError("MongoDB database path is invalid.");
  }
  const database = rawPath ? decodeCredentialPart(rawPath, "name") : undefined;

  let authSource: string | undefined;
  let replicaSet: string | undefined;
  let appName: string | undefined;
  let retryWrites: boolean | undefined;
  let w: string | undefined;
  let readPreference:
    | "primary"
    | "primaryPreferred"
    | "secondaryPreferred"
    | undefined;

  for (const [key, value] of parsed.searchParams.entries()) {
    if (!ALLOWED_QUERY_KEYS.has(key)) {
      throw new UriValidationError(`Query parameter "${key}" is not allowed.`);
    }

    if (key === "tls" || key === "ssl") {
      if (value.toLowerCase() !== "true") {
        throw new UriValidationError("TLS must remain enabled.");
      }
    } else if (key === "authSource") {
      authSource = value;
    } else if (key === "replicaSet") {
      replicaSet = value;
    } else if (key === "appName") {
      appName = value;
    } else if (key === "retryWrites") {
      if (value !== "true" && value !== "false") {
        throw new UriValidationError("Invalid retryWrites value.");
      }
      retryWrites = value === "true";
    } else if (key === "w") {
      w = value;
    } else if (key === "readPreference") {
      if (!ALLOWED_READ_PREFERENCES.has(value)) {
        throw new UriValidationError("Unsupported readPreference value.");
      }
      readPreference = value as
        | "primary"
        | "primaryPreferred"
        | "secondaryPreferred";
    }
  }

  return {
    engine: "mongo",
    srv,
    hosts,
    user,
    password,
    ...(database ? { database } : {}),
    tls: true,
    ...(authSource ? { authSource } : {}),
    ...(replicaSet ? { replicaSet } : {}),
    ...(appName ? { appName } : {}),
    ...(retryWrites !== undefined ? { retryWrites } : {}),
    ...(w ? { w } : {}),
    ...(readPreference ? { readPreference } : {}),
  };
}

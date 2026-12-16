import "server-only";
import { Client, type ClientConfig } from "pg";
import type { ParsedPostgresConfig, ValidatedAddress } from "@/server/security";

const INITIAL_CONNECT_TIMEOUT_MS = 8000;
const RETRY_CONNECT_TIMEOUT_MS = 15000;
const STATEMENT_TIMEOUT_MS = 10000;
const QUERY_TIMEOUT_MS = 12000;
const IDLE_IN_TX_TIMEOUT_MS = 5000;

function isConnectionTimeoutError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const code = Object.getOwnPropertyDescriptor(err, "code")?.value;
  const msg = Object.getOwnPropertyDescriptor(err, "message")?.value;
  if (code === "ETIMEDOUT" || code === "ESOCKETTIMEDOUT") {
    return true;
  }
  return typeof msg === "string" && msg.toLowerCase().includes("timeout");
}

function isAddressUnreachableError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const code = Object.getOwnPropertyDescriptor(err, "code")?.value;
  return code === "ENETUNREACH" || code === "EHOSTUNREACH";
}

export function buildClientConfig(
  parsed: ParsedPostgresConfig,
  resolved: ValidatedAddress,
  connectionTimeoutMillis: number
): ClientConfig {
  const isTransactionPooler = parsed.port === 6543;
  return {
    host: resolved.address,
    port: parsed.port,
    user: parsed.user,
    password: parsed.password,
    database: parsed.database,
    ssl:
      parsed.sslmode === "disable"
        ? false
        : {
            rejectUnauthorized: true,
            servername: parsed.host,
          },
    connectionTimeoutMillis,
    statement_timeout: STATEMENT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
    idle_in_transaction_session_timeout: IDLE_IN_TX_TIMEOUT_MS,
    application_name: "dbscope",
    ...(isTransactionPooler
      ? {}
      : { options: "-c default_transaction_read_only=on" }),
  };
}

async function connectOnce(
  parsed: ParsedPostgresConfig,
  resolved: ValidatedAddress,
  timeoutMs: number
): Promise<Client> {
  const client = new Client(buildClientConfig(parsed, resolved, timeoutMs));
  try {
    await client.connect();
    return client;
  } catch (err) {
    await client.end().catch(() => {});
    throw err;
  }
}

async function connectWithFallback(
  parsed: ParsedPostgresConfig,
  addresses: ReadonlyArray<ValidatedAddress>,
  timeoutMs: number
): Promise<Client> {
  let lastError: unknown;
  for (const [i, addr] of addresses.entries()) {
    try {
      return await connectOnce(parsed, addr, timeoutMs);
    } catch (err) {
      lastError = err;
      if (isAddressUnreachableError(err) && i + 1 < addresses.length) {
        continue;
      }
      throw err;
    }
  }
  throw lastError ?? new Error("No validated IP address available.");
}

export async function withReadOnlyPgClient<T>(
  parsed: ParsedPostgresConfig,
  resolved: ValidatedAddress | ReadonlyArray<ValidatedAddress>,
  fn: (client: Client) => Promise<T>
): Promise<T> {
  const candidates = Array.isArray(resolved) ? resolved : [resolved];
  // Prefer IPv4 first when both A and AAAA records exist for dual-stack compatibility.
  const ordered = [
    ...candidates.filter((a) => a.family === 4),
    ...candidates.filter((a) => a.family !== 4),
  ];

  let client: Client;
  try {
    client = await connectWithFallback(parsed, ordered, INITIAL_CONNECT_TIMEOUT_MS);
  } catch (err) {
    // Allow one retry with a longer timeout for scale-to-zero cold starts.
    if (!isConnectionTimeoutError(err)) {
      throw err;
    }
    client = await connectWithFallback(parsed, ordered, RETRY_CONNECT_TIMEOUT_MS);
  }

  try {
    await client.query("BEGIN READ ONLY");
    return await fn(client);
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    await client.end().catch(() => {});
  }
}

import "server-only";
import type { Client } from "pg";
import { db } from "@/server/db/client";
import { introspectionEvent } from "@/server/db/schema";
import {
  hashHost,
  isPrivateHostOverrideEnabled,
  parsePostgresUri,
  toErrorCode,
  validatePostgresTarget,
} from "@/server/security";
import { withReadOnlyPgClient } from "./connect";
import {
  SQL_COLUMNS,
  SQL_CONSTRAINTS,
  SQL_DOMAINS,
  SQL_ENUMS,
  SQL_EXTENSIONS,
  SQL_INDEXES,
  SQL_POLICIES,
  SQL_SCHEMAS,
  SQL_SEQUENCES,
  SQL_TABLES,
  SQL_TRIGGERS,
} from "./queries";
import {
  buildPgSnapshot,
  MAX_PG_COLUMNS,
  MAX_PG_TABLES,
  type RawColumnRow,
  type RawConstraintRow,
  type RawDomainRow,
  type RawEnumRow,
  type RawExtensionRow,
  type RawIndexRow,
  type RawPolicyRow,
  type RawSchemaRow,
  type RawSequenceRow,
  type RawTableRow,
  type RawTriggerRow,
} from "./transform";
import type { PgSnapshot } from "./types";

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // ~2 MB

function isInsufficientPrivilege(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  return Object.getOwnPropertyDescriptor(err, "code")?.value === "42501";
}

async function runSection<TRow>(
  client: Client,
  sectionName: string,
  sql: string,
  params: unknown[],
  warnings: string[]
): Promise<TRow[]> {
  try {
    const result = await client.query(sql, params);
    return result.rows as TRow[];
  } catch (err) {
    if (isInsufficientPrivilege(err)) {
      warnings.push(
        `Insufficient privilege to read ${sectionName}; partial results returned.`
      );
      return [];
    }
    throw err;
  }
}

export async function introspectPostgres(params: {
  uri: string;
  userId: string;
}): Promise<PgSnapshot> {
  const startedAt = Date.now();
  const parsed = parsePostgresUri(params.uri, {
    allowLocalDev: isPrivateHostOverrideEnabled(),
  });
  const hostHash = hashHost(parsed.host);

  let status: "success" | "error" = "error";
  let errorCode: string | null = null;
  let objectCount = 0;

  try {
    const addresses = await validatePostgresTarget(parsed.host, parsed.port);
    const primaryAddress = addresses[0];
    if (!primaryAddress) {
      throw new Error("No validated IP address available.");
    }

    const warnings: string[] = [];

    const raw = await withReadOnlyPgClient(
      parsed,
      primaryAddress,
      async (client) => {
        const schemas = await runSection<RawSchemaRow>(
          client,
          "schemas",
          SQL_SCHEMAS,
          [],
          warnings
        );
        const tables = await runSection<RawTableRow>(
          client,
          "tables",
          SQL_TABLES,
          [MAX_PG_TABLES + 1],
          warnings
        );
        const columns = await runSection<RawColumnRow>(
          client,
          "columns",
          SQL_COLUMNS,
          [MAX_PG_COLUMNS + 1],
          warnings
        );
        const constraints = await runSection<RawConstraintRow>(
          client,
          "constraints",
          SQL_CONSTRAINTS,
          [],
          warnings
        );
        const indexes = await runSection<RawIndexRow>(
          client,
          "indexes",
          SQL_INDEXES,
          [],
          warnings
        );
        const enums = await runSection<RawEnumRow>(
          client,
          "enums",
          SQL_ENUMS,
          [],
          warnings
        );
        const domains = await runSection<RawDomainRow>(
          client,
          "domains",
          SQL_DOMAINS,
          [],
          warnings
        );
        const extensions = await runSection<RawExtensionRow>(
          client,
          "extensions",
          SQL_EXTENSIONS,
          [],
          warnings
        );
        const sequences = await runSection<RawSequenceRow>(
          client,
          "sequences",
          SQL_SEQUENCES,
          [],
          warnings
        );
        const triggers = await runSection<RawTriggerRow>(
          client,
          "triggers",
          SQL_TRIGGERS,
          [],
          warnings
        );
        const policies = await runSection<RawPolicyRow>(
          client,
          "RLS policies",
          SQL_POLICIES,
          [],
          warnings
        );

        return {
          schemas,
          tables,
          columns,
          constraints,
          indexes,
          enums,
          domains,
          extensions,
          sequences,
          triggers,
          policies,
        };
      }
    );

    const snapshot = buildPgSnapshot(raw, {
      database: parsed.database,
      warnings,
      durationMs: Math.max(1, Date.now() - startedAt),
    });

    const payloadBytes = Buffer.byteLength(JSON.stringify(snapshot), "utf8");
    if (payloadBytes > MAX_RESPONSE_BYTES) {
      const tooLarge = new Error("Snapshot exceeds response size limit.");
      (tooLarge as Error & { code?: string }).code = "TOO_LARGE";
      throw tooLarge;
    }

    status = "success";
    objectCount = snapshot.tables.length;
    return snapshot;
  } catch (err) {
    errorCode = toErrorCode(err);
    throw err;
  } finally {
    await db
      .insert(introspectionEvent)
      .values({
        userId: params.userId,
        engine: "pg",
        hostHash,
        status,
        errorCode,
        durationMs: Math.max(1, Date.now() - startedAt),
        objectCount,
      })
      .catch(() => {});
  }
}

import "server-only";
import { db } from "@/server/db/client";
import { introspectionEvent } from "@/server/db/schema";
import {
  hashHost,
  parseMongoUri,
  toErrorCode,
  validateMongoTargets,
} from "@/server/security";
import { withMongoClient } from "./connect";
import { inferMongoCollectionSchema } from "./infer";
import {
  mongoSnapshotSchema,
  type MongoCollectionInfo,
  type MongoIndexInfo,
  type MongoSnapshot,
  type MongoCollectionSchema,
} from "./types";

const MAX_COLLECTIONS = 200;
const MAX_SAMPLE_BYTES = 8 * 1024 * 1024; // 8 MB hard cap on sampled documents
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // ~2 MB response limit

function isPermissionError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const code = Object.getOwnPropertyDescriptor(err, "code")?.value;
  const msg = Object.getOwnPropertyDescriptor(err, "message")?.value;
  return (
    code === 13 ||
    (typeof msg === "string" && msg.toLowerCase().includes("not authorized"))
  );
}

function normalizeIndexes(
  rawIndexes: ReadonlyArray<Record<string, unknown>>
): MongoIndexInfo[] {
  return rawIndexes.map((idx) => {
    const keyObj =
      typeof idx.key === "object" && idx.key !== null
        ? (idx.key as Record<string, unknown>)
        : {};
    const keys = Object.entries(keyObj).map(([field, dir]) => ({
      field,
      direction: String(dir),
    }));

    const partialObj =
      typeof idx.partialFilterExpression === "object" &&
      idx.partialFilterExpression !== null
        ? (idx.partialFilterExpression as Record<string, unknown>)
        : null;

    return {
      name: typeof idx.name === "string" ? idx.name : "unnamed",
      keys,
      unique: idx.unique === true,
      sparse: idx.sparse === true,
      // Expose partial filter keys only, never filter values.
      partialFilterKeys: partialObj ? Object.keys(partialObj) : [],
      expireAfterSeconds:
        typeof idx.expireAfterSeconds === "number"
          ? idx.expireAfterSeconds
          : null,
    };
  });
}

export async function introspectMongoOverview(params: {
  uri: string;
  database?: string;
  userId: string;
}): Promise<MongoSnapshot> {
  const startedAt = Date.now();
  const parsed = parseMongoUri(params.uri);
  const hostHash = hashHost(parsed.hosts[0]?.host ?? "unknown");

  let status: "success" | "error" = "error";
  let errorCode: string | null = null;
  let objectCount = 0;

  try {
    await validateMongoTargets(parsed.srv, parsed.hosts);
    const warnings: string[] = [];

    const snapshot = await withMongoClient(parsed, async (client) => {
      let databases: string[] = [];
      let listingRestricted = false;
      const fallbackDb = params.database ?? parsed.database ?? "admin";

      try {
        const dbList = await client
          .db("admin")
          .admin()
          .listDatabases({ nameOnly: true });
        databases = dbList.databases
          .map((d) => d.name)
          .filter((name) => !name.startsWith("system."));
      } catch (err) {
        if (isPermissionError(err)) {
          listingRestricted = true;
          databases = [fallbackDb];
          warnings.push(
            "Database listing is restricted; showing the target database from the connection."
          );
        } else {
          throw err;
        }
      }

      const activeDbName =
        params.database ?? parsed.database ?? databases[0] ?? fallbackDb;
      if (!databases.includes(activeDbName)) {
        databases = [activeDbName, ...databases];
      }

      const targetDb = client.db(activeDbName);
      const rawCollections = await targetDb
        .listCollections({}, { maxTimeMS: 10000 })
        .toArray();

      const filtered = rawCollections.filter(
        (col) => !col.name.startsWith("system.")
      );
      if (filtered.length > MAX_COLLECTIONS) {
        warnings.push(
          `Collection list truncated at ${MAX_COLLECTIONS} collections.`
        );
      }

      const collections: MongoCollectionInfo[] = [];
      for (const colInfo of filtered.slice(0, MAX_COLLECTIONS)) {
        const colType =
          colInfo.type === "view"
            ? "view"
            : colInfo.type === "timeseries"
              ? "timeseries"
              : "collection";

        const opts =
          "options" in colInfo &&
          typeof colInfo.options === "object" &&
          colInfo.options !== null
            ? (colInfo.options as Record<string, unknown>)
            : {};
        const validatorRaw =
          typeof opts.validator === "object" && opts.validator !== null
            ? (opts.validator as Record<string, unknown>)
            : null;
        const jsonSchemaValidator =
          validatorRaw &&
          typeof validatorRaw.$jsonSchema === "object" &&
          validatorRaw.$jsonSchema !== null
            ? (validatorRaw.$jsonSchema as Record<string, unknown>)
            : validatorRaw;

        const tsOpts =
          typeof opts.timeseries === "object" && opts.timeseries !== null
            ? (opts.timeseries as Record<string, unknown>)
            : null;

        let indexes: MongoIndexInfo[] = [];
        let estimatedDocumentCount: number | null = null;
        let storageSizeBytes: number | null = null;
        let avgObjSizeBytes: number | null = null;

        if (colType !== "view") {
          const collectionHandle = targetDb.collection(colInfo.name);
          try {
            const rawIdx = await collectionHandle
              .listIndexes({ maxTimeMS: 8000 })
              .toArray();
            indexes = normalizeIndexes(rawIdx);
          } catch (err) {
            if (isPermissionError(err)) {
              warnings.push(
                `Insufficient privilege to list indexes on ${colInfo.name}.`
              );
            } else {
              throw err;
            }
          }

          try {
            estimatedDocumentCount =
              await collectionHandle.estimatedDocumentCount({
                maxTimeMS: 5000,
              });
          } catch {
            estimatedDocumentCount = null;
          }

          try {
            const stats = await targetDb.command(
              { collStats: colInfo.name },
              { timeoutMS: 5000 }
            );
            storageSizeBytes =
              typeof stats.storageSize === "number" ? stats.storageSize : null;
            avgObjSizeBytes =
              typeof stats.avgObjSize === "number" ? stats.avgObjSize : null;
          } catch {
            // collStats is optional if user lacks privileges.
          }
        }

        collections.push({
          name: colInfo.name,
          type: colType,
          capped: opts.capped === true,
          options: {
            validator: jsonSchemaValidator,
            validationLevel:
              typeof opts.validationLevel === "string"
                ? opts.validationLevel
                : null,
            validationAction:
              typeof opts.validationAction === "string"
                ? opts.validationAction
                : null,
            timeField:
              tsOpts && typeof tsOpts.timeField === "string"
                ? tsOpts.timeField
                : null,
            metaField:
              tsOpts && typeof tsOpts.metaField === "string"
                ? tsOpts.metaField
                : null,
            granularity:
              tsOpts && typeof tsOpts.granularity === "string"
                ? tsOpts.granularity
                : null,
          },
          indexes,
          estimatedDocumentCount,
          storageSizeBytes,
          avgObjSizeBytes,
        });
      }

      return mongoSnapshotSchema.parse({
        engine: "mongo",
        database: activeDbName,
        databases,
        listingRestricted,
        collections,
        warnings,
        durationMs: Math.max(1, Date.now() - startedAt),
      });
    });

    if (Buffer.byteLength(JSON.stringify(snapshot), "utf8") > MAX_RESPONSE_BYTES) {
      const tooLarge = new Error("Snapshot exceeds response size limit.");
      (tooLarge as Error & { code?: string }).code = "TOO_LARGE";
      throw tooLarge;
    }

    status = "success";
    objectCount = snapshot.collections.length;
    return snapshot;
  } catch (err) {
    errorCode = toErrorCode(err);
    throw err;
  } finally {
    await db
      .insert(introspectionEvent)
      .values({
        userId: params.userId,
        engine: "mongo",
        hostHash,
        status,
        errorCode,
        durationMs: Math.max(1, Date.now() - startedAt),
        objectCount,
      })
      .catch(() => {});
  }
}

export async function introspectMongoCollectionSchema(params: {
  uri: string;
  database: string;
  collection: string;
  sampleSize: number;
  userId: string;
}): Promise<MongoCollectionSchema> {
  const startedAt = Date.now();
  const parsed = parseMongoUri(params.uri);
  const hostHash = hashHost(parsed.hosts[0]?.host ?? "unknown");

  let status: "success" | "error" = "error";
  let errorCode: string | null = null;
  let objectCount = 0;

  try {
    await validateMongoTargets(parsed.srv, parsed.hosts);
    const warnings: string[] = [];

    const schemaResult = await withMongoClient(parsed, async (client) => {
      const targetDb = client.db(params.database);
      const colList = await targetDb
        .listCollections({}, { nameOnly: true, maxTimeMS: 8000 })
        .toArray();
      const collectionNames = colList
        .map((c) => c.name)
        .filter((name) => !name.startsWith("system."));

      const collectionHandle = targetDb.collection(params.collection);
      let totalEstimate: number | null = null;
      try {
        totalEstimate = await collectionHandle.estimatedDocumentCount({
          maxTimeMS: 5000,
        });
      } catch {
        totalEstimate = null;
      }

      const cursor = collectionHandle.aggregate<Record<string, unknown>>(
        [{ $sample: { size: params.sampleSize } }],
        { maxTimeMS: 10000, allowDiskUse: false }
      );

      const sampledDocs: Record<string, unknown>[] = [];
      let bytesRead = 0;

      for await (const doc of cursor) {
        const approxBytes = Buffer.byteLength(JSON.stringify(doc), "utf8");
        if (bytesRead + approxBytes > MAX_SAMPLE_BYTES) {
          warnings.push(
            "Sample byte cap reached; schema inferred from partial sample."
          );
          break;
        }
        bytesRead += approxBytes;
        sampledDocs.push(doc);
      }

      const result = inferMongoCollectionSchema(sampledDocs, {
        database: params.database,
        collection: params.collection,
        totalEstimate,
        collectionNames,
        warnings,
        durationMs: Math.max(1, Date.now() - startedAt),
      });

      // Discard sampled documents immediately after inference.
      sampledDocs.length = 0;
      return result;
    });

    status = "success";
    objectCount = schemaResult.fields.length;
    return schemaResult;
  } catch (err) {
    errorCode = toErrorCode(err);
    throw err;
  } finally {
    await db
      .insert(introspectionEvent)
      .values({
        userId: params.userId,
        engine: "mongo",
        hostHash,
        status,
        errorCode,
        durationMs: Math.max(1, Date.now() - startedAt),
        objectCount,
      })
      .catch(() => {});
  }
}

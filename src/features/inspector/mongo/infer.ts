import {
  mongoCollectionSchemaResponseSchema,
  type MongoCollectionSchema,
  type MongoInferredField,
  type MongoInferredRef,
  type MongoTypeShare,
} from "./types";

export const MAX_MONGO_DEPTH = 6;
export const MAX_MONGO_FIELDS = 500;

interface FieldAccumulator {
  presentDocCount: number;
  lastSeenDocIndex: number;
  totalObservations: number;
  typeCounts: Map<string, number>;
  elementTotal: number;
  elementTypeCounts: Map<string, number>;
}

function detectBsonType(value: unknown): string {
  if (value === null) return "Null";
  if (value === undefined) return "Undefined";
  if (Array.isArray(value)) return "Array";
  if (value instanceof Date) return "Date";
  if (value instanceof RegExp) return "RegExp";
  if (value instanceof Uint8Array) return "Binary";

  if (typeof value === "object") {
    const bsonType = (value as { _bsontype?: unknown })._bsontype;
    if (typeof bsonType === "string") {
      return bsonType;
    }
    return "Object";
  }

  switch (typeof value) {
    case "string":
      return "String";
    case "boolean":
      return "Boolean";
    case "number":
      return Number.isInteger(value) ? "Int32" : "Double";
    case "bigint":
      return "Long";
    default:
      return "Unknown";
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Date) &&
    !(value instanceof RegExp) &&
    !(value instanceof Uint8Array) &&
    typeof (value as { _bsontype?: unknown })._bsontype !== "string"
  );
}

function incrementMap(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function toShares(
  counts: Map<string, number>,
  total: number
): MongoTypeShare[] {
  if (total <= 0) return [];
  return Array.from(counts.entries())
    .map(([type, count]) => ({
      type,
      percentage: Math.round((count / total) * 1000) / 10,
    }))
    .sort((a, b) => b.percentage - a.percentage || a.type.localeCompare(b.type));
}

function inferObjectIdReference(
  path: string,
  types: ReadonlyArray<MongoTypeShare>,
  collectionNames: ReadonlyArray<string>
): MongoInferredRef | undefined {
  const hasObjectId = types.some((t) => t.type === "ObjectId");
  if (!hasObjectId) return undefined;

  const leaf = path.split(".").pop()?.replace(/\[\]$/, "") ?? "";
  if (!leaf || leaf === "_id") return undefined;

  let stem = "";
  if (leaf.endsWith("_id") && leaf.length > 3) {
    stem = leaf.slice(0, -3);
  } else if (leaf.endsWith("Id") && leaf.length > 2) {
    stem = leaf.slice(0, -2);
  } else {
    return undefined;
  }

  const normalizedStem = stem.toLowerCase();
  const candidates = new Set([
    normalizedStem,
    `${normalizedStem}s`,
    `${normalizedStem}es`,
    normalizedStem.endsWith("y") ? `${normalizedStem.slice(0, -1)}ies` : "",
  ]);

  const match = collectionNames.find((col) =>
    candidates.has(col.toLowerCase())
  );
  if (!match) return undefined;

  return {
    targetCollection: match,
    confidence: "inferred, unverified",
  };
}

export function inferMongoCollectionSchema(
  documents: ReadonlyArray<Record<string, unknown>>,
  meta: {
    database: string;
    collection: string;
    totalEstimate: number | null;
    collectionNames: ReadonlyArray<string>;
    warnings: string[];
    durationMs: number;
  }
): MongoCollectionSchema {
  const fieldsMap = new Map<string, FieldAccumulator>();
  let truncated = false;
  const warnings = [...meta.warnings];

  function getOrCreateField(path: string): FieldAccumulator | null {
    const existing = fieldsMap.get(path);
    if (existing) return existing;
    if (fieldsMap.size >= MAX_MONGO_FIELDS) {
      truncated = true;
      return null;
    }
    const created: FieldAccumulator = {
      presentDocCount: 0,
      lastSeenDocIndex: -1,
      totalObservations: 0,
      typeCounts: new Map(),
      elementTotal: 0,
      elementTypeCounts: new Map(),
    };
    fieldsMap.set(path, created);
    return created;
  }

  function walkObject(
    obj: Record<string, unknown>,
    prefix: string,
    depth: number,
    docIndex: number
  ): void {
    for (const [key, value] of Object.entries(obj)) {
      if (value === undefined) continue;
      const path = prefix ? `${prefix}.${key}` : key;
      const acc = getOrCreateField(path);
      if (!acc) return;

      if (acc.lastSeenDocIndex !== docIndex) {
        acc.presentDocCount += 1;
        acc.lastSeenDocIndex = docIndex;
      }

      const detectedType = detectBsonType(value);
      acc.totalObservations += 1;
      incrementMap(acc.typeCounts, detectedType);

      if (Array.isArray(value)) {
        for (const elem of value) {
          const elemType = detectBsonType(elem);
          acc.elementTotal += 1;
          incrementMap(acc.elementTypeCounts, elemType);

          if (depth < MAX_MONGO_DEPTH && isPlainObject(elem)) {
            walkObject(elem, `${path}[]`, depth + 1, docIndex);
          }
        }
      } else if (depth < MAX_MONGO_DEPTH && isPlainObject(value)) {
        walkObject(value, path, depth + 1, docIndex);
      }
    }
  }

  documents.forEach((doc, index) => {
    walkObject(doc, "", 1, index);
  });

  if (truncated) {
    warnings.push(
      `Field inference truncated at ${MAX_MONGO_FIELDS} fields.`
    );
  }

  const sampled = documents.length;
  const fields: MongoInferredField[] = Array.from(fieldsMap.entries())
    .map(([path, acc]) => {
      const types = toShares(acc.typeCounts, acc.totalObservations);
      const presencePercentage =
        sampled > 0
          ? Math.round((acc.presentDocCount / sampled) * 1000) / 10
          : 0;
      const inferredReference = inferObjectIdReference(
        path,
        types,
        meta.collectionNames
      );

      return {
        path,
        types,
        presencePercentage,
        required: sampled > 0 && acc.presentDocCount === sampled,
        arrayElementTypes: toShares(acc.elementTypeCounts, acc.elementTotal),
        ...(inferredReference ? { inferredReference } : {}),
      };
    })
    .sort((a, b) => a.path.localeCompare(b.path));

  return mongoCollectionSchemaResponseSchema.parse({
    database: meta.database,
    collection: meta.collection,
    sampled,
    totalEstimate: meta.totalEstimate,
    truncated,
    maxDepth: MAX_MONGO_DEPTH,
    maxFields: MAX_MONGO_FIELDS,
    fields,
    warnings,
    durationMs: meta.durationMs,
  });
}

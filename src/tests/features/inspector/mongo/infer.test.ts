import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import {
  inferMongoCollectionSchema,
  MAX_MONGO_DEPTH,
  MAX_MONGO_FIELDS,
} from "@/features/inspector/mongo/infer";
import {
  mongoCollectionNameSchema,
  mongoDatabaseNameSchema,
} from "@/features/inspector/mongo/schemas";

describe("mongo schema inference", () => {
  it("infers mixed types, nulls vs missing, nested arrays of objects, and ObjectId references without leaking any values", () => {
    const oid1 = new ObjectId();
    const oid2 = new ObjectId();
    const secretValues = [
      "alice@sensitive-domain.example",
      "bob@sensitive-domain.example",
      "SECRET-SKU-9911",
      "CONFIDENTIAL_NOTE_XYZ",
      oid1.toHexString(),
      oid2.toHexString(),
    ];

    const docs: Array<Record<string, unknown>> = [
      {
        _id: new ObjectId(),
        userId: oid1,
        email: "alice@sensitive-domain.example",
        score: 100,
        note: null,
        items: [
          { sku: "SECRET-SKU-9911", qty: 2 },
          { sku: "SECRET-SKU-9911", qty: 1 },
        ],
      },
      {
        _id: new ObjectId(),
        userId: oid2,
        email: "bob@sensitive-domain.example",
        score: "pending",
        note: "CONFIDENTIAL_NOTE_XYZ",
        items: [{ sku: "SECRET-SKU-9911", qty: 5 }],
      },
    ];

    const result = inferMongoCollectionSchema(docs, {
      database: "app_db",
      collection: "orders",
      totalEstimate: 2500,
      collectionNames: ["users", "orders"],
      warnings: [],
      durationMs: 18,
    });

    expect(result.sampled).toBe(2);
    expect(result.totalEstimate).toBe(2500);
    expect(result.truncated).toBe(false);

    const byPath = new Map(result.fields.map((f) => [f.path, f]));

    // note is null in doc 1 and string in doc 2 -> 100% present, required=true, 50% Null / 50% String
    expect(byPath.get("note")).toMatchObject({
      presencePercentage: 100,
      required: true,
      types: [
        { type: "Null", percentage: 50 },
        { type: "String", percentage: 50 },
      ],
    });

    // score is mixed Int32 and String
    expect(byPath.get("score")?.types).toEqual([
      { type: "Int32", percentage: 50 },
      { type: "String", percentage: 50 },
    ]);

    // items[].sku nested inside array of objects
    expect(byPath.get("items")?.arrayElementTypes).toEqual([
      { type: "Object", percentage: 100 },
    ]);
    expect(byPath.get("items[].sku")).toMatchObject({
      presencePercentage: 100,
      required: true,
      types: [{ type: "String", percentage: 100 }],
    });

    // userId matches "users" collection
    expect(byPath.get("userId")?.inferredReference).toEqual({
      targetCollection: "users",
      confidence: "inferred, unverified",
    });

    // Zero fixture values may appear anywhere in the serialized output.
    const serialized = JSON.stringify(result);
    for (const secret of secretValues) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("distinguishes missing keys from null values in presencePercentage", () => {
    const docs = [{ a: null }, { b: 1 }];
    const result = inferMongoCollectionSchema(docs, {
      database: "db",
      collection: "col",
      totalEstimate: 2,
      collectionNames: ["col"],
      warnings: [],
      durationMs: 5,
    });
    const byPath = new Map(result.fields.map((f) => [f.path, f]));
    expect(byPath.get("a")).toMatchObject({
      presencePercentage: 50,
      required: false,
      types: [{ type: "Null", percentage: 100 }],
    });
  });

  it("enforces max depth 6 and max 500 fields truncation", () => {
    const deepDoc: Record<string, unknown> = {
      l1: { l2: { l3: { l4: { l5: { l6: { l7: "too-deep" } } } } } },
    };
    const wideDoc: Record<string, unknown> = {};
    for (let i = 0; i < MAX_MONGO_FIELDS + 10; i++) {
      wideDoc[`field_${i}`] = i;
    }

    const deepResult = inferMongoCollectionSchema([deepDoc], {
      database: "db",
      collection: "deep",
      totalEstimate: 1,
      collectionNames: ["deep"],
      warnings: [],
      durationMs: 1,
    });
    const paths = deepResult.fields.map((f) => f.path);
    expect(paths).toContain("l1.l2.l3.l4.l5.l6");
    expect(paths).not.toContain("l1.l2.l3.l4.l5.l6.l7");
    expect(deepResult.maxDepth).toBe(MAX_MONGO_DEPTH);

    const wideResult = inferMongoCollectionSchema([wideDoc], {
      database: "db",
      collection: "wide",
      totalEstimate: 1,
      collectionNames: ["wide"],
      warnings: [],
      durationMs: 1,
    });
    expect(wideResult.truncated).toBe(true);
    expect(wideResult.fields).toHaveLength(MAX_MONGO_FIELDS);
  });

  it("validates database and collection identifiers", () => {
    expect(mongoDatabaseNameSchema.safeParse("app_db").success).toBe(true);
    expect(mongoDatabaseNameSchema.safeParse("system.local").success).toBe(
      false
    );
    expect(mongoCollectionNameSchema.safeParse("orders").success).toBe(true);
    expect(mongoCollectionNameSchema.safeParse("system.users").success).toBe(
      false
    );
    expect(mongoCollectionNameSchema.safeParse("bad$name").success).toBe(false);
    expect(mongoCollectionNameSchema.safeParse("bad\0name").success).toBe(
      false
    );
  });
});

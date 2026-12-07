import { describe, expect, it } from "vitest";
import {
  EXPORT_HEADER_TEXT,
  exportMongoJson,
  exportMongoMarkdown,
  exportMongoMongoose,
  exportMongoTypeScript,
  exportPgDrizzle,
  exportPgJson,
  exportPgMarkdown,
  exportPgPrisma,
  exportPgSqlDdl,
  exportPgTypeScript,
  quotePgIdent,
} from "@/features/export";
import {
  toCamelCaseIdent,
  toMermaidEntityName,
  toPascalCaseIdent,
} from "@/features/export/identifiers";
import type {
  MongoCollectionSchema,
  MongoSnapshot,
} from "@/features/inspector/mongo/types";
import type { PgSnapshot } from "@/features/inspector/postgres/types";

const pgFixture: PgSnapshot = {
  engine: "postgres",
  database: "shop_db",
  schemas: [
    { name: "app", comment: null },
    { name: "public", comment: null },
  ],
  tables: [
    {
      schema: "app",
      name: 'order"items',
      kind: "table",
      comment: "Line items",
      rowEstimate: 100,
      tableBytes: 8192,
      indexBytes: 4096,
      totalBytes: 12288,
      rlsEnabled: true,
      columns: [
        {
          name: "id",
          ordinal: 1,
          dataType: "uuid",
          nullable: false,
          defaultValue: null,
          identity: null,
          generated: null,
          collation: null,
          comment: null,
        },
        {
          name: "First Name",
          ordinal: 2,
          dataType: "text",
          nullable: true,
          defaultValue: null,
          identity: null,
          generated: null,
          collation: null,
          comment: null,
        },
        {
          name: "geo",
          ordinal: 3,
          dataType: "geometry(Point,4326)",
          nullable: false,
          defaultValue: null,
          identity: null,
          generated: null,
          collation: null,
          comment: null,
        },
      ],
      constraints: [
        {
          name: "order_items_pkey",
          type: "PRIMARY KEY",
          columns: ["id"],
          definition: "PRIMARY KEY (id)",
          foreignTableSchema: null,
          foreignTableName: null,
          foreignColumns: [],
          onUpdate: null,
          onDelete: null,
        },
      ],
      indexes: [
        {
          name: "idx_first_name",
          method: "btree",
          columns: ["First Name"],
          isUnique: false,
          isPrimary: false,
          predicate: null,
          sizeBytes: 4096,
        },
      ],
      triggers: [],
      policies: [],
    },
    {
      schema: "public",
      name: "café_users",
      kind: "table",
      comment: null,
      rowEstimate: 20,
      tableBytes: 4096,
      indexBytes: 0,
      totalBytes: 4096,
      rlsEnabled: false,
      columns: [
        {
          name: "id",
          ordinal: 1,
          dataType: "integer",
          nullable: false,
          defaultValue: null,
          identity: "always",
          generated: null,
          collation: null,
          comment: null,
        },
      ],
      constraints: [],
      indexes: [],
      triggers: [],
      policies: [],
    },
  ],
  relations: [
    {
      id: "rel_1",
      constraintName: "fk_item_user",
      fromSchema: "app",
      fromTable: 'order"items',
      fromColumns: ["id"],
      toSchema: "public",
      toTable: "café_users",
      toColumns: ["id"],
      onUpdate: "NO ACTION",
      onDelete: "CASCADE",
    },
  ],
  enums: [{ schema: "app", name: "status", values: ["open", "closed"] }],
  domains: [],
  extensions: [],
  sequences: [],
  caps: {
    maxTables: 500,
    maxColumns: 5000,
    tableCount: 2,
    columnCount: 4,
    truncated: false,
  },
  warnings: [],
  durationMs: 25,
};

const mongoOverviewFixture: MongoSnapshot = {
  engine: "mongo",
  database: "analytics",
  databases: ["analytics"],
  listingRestricted: false,
  collections: [
    {
      name: "events",
      type: "collection",
      capped: false,
      options: {
        validator: null,
        validationLevel: null,
        validationAction: null,
        timeField: null,
        metaField: null,
        granularity: null,
      },
      indexes: [
        {
          name: "_id_",
          keys: [{ field: "_id", direction: "1" }],
          unique: false,
          sparse: false,
          partialFilterKeys: [],
          expireAfterSeconds: null,
        },
      ],
      estimatedDocumentCount: 500,
      storageSizeBytes: 32768,
      avgObjSizeBytes: 256,
    },
  ],
  warnings: [],
  durationMs: 14,
};

const mongoSchemaFixture: MongoCollectionSchema = {
  database: "analytics",
  collection: "events",
  sampled: 50,
  totalEstimate: 500,
  truncated: false,
  maxDepth: 6,
  maxFields: 500,
  fields: [
    {
      path: "_id",
      types: [{ type: "ObjectId", percentage: 100 }],
      presencePercentage: 100,
      required: true,
      arrayElementTypes: [],
    },
    {
      path: "userId",
      types: [{ type: "ObjectId", percentage: 100 }],
      presencePercentage: 100,
      required: true,
      arrayElementTypes: [],
      inferredReference: {
        targetCollection: "users",
        confidence: "inferred, unverified",
      },
    },
    {
      path: "payload",
      types: [
        { type: "String", percentage: 60 },
        { type: "Int32", percentage: 40 },
      ],
      presencePercentage: 80,
      required: false,
      arrayElementTypes: [],
    },
    {
      path: "exotic",
      types: [{ type: "CustomBson", percentage: 100 }],
      presencePercentage: 10,
      required: false,
      arrayElementTypes: [],
    },
  ],
  warnings: [],
  durationMs: 19,
};

describe("identifier quoting and normalization", () => {
  it("quotes SQL identifiers safely with embedded quotes, spaces, uppercase, and unicode", () => {
    expect(quotePgIdent('order"items')).toBe('"order""items"');
    expect(quotePgIdent("First Name")).toBe('"First Name"');
    expect(quotePgIdent("café_users")).toBe('"café_users"');
  });

  it("normalizes TS/JS identifiers and avoids reserved words", () => {
    expect(toCamelCaseIdent("type")).toBe("type_");
    expect(toCamelCaseIdent("First Name")).toBe("firstName");
    expect(toPascalCaseIdent("café_users")).toBe("CafeUsers");
    expect(toMermaidEntityName("app", 'order"items')).toBe("app_order_items");
  });
});

describe("postgres exporters", () => {
  it("generates all Postgres export formats with header notice and unsupported type fallbacks", () => {
    const json = exportPgJson(pgFixture);
    expect(json).toContain(EXPORT_HEADER_TEXT);

    const md = exportPgMarkdown(pgFixture);
    expect(md).toContain("```mermaid");
    expect(md).toContain("erDiagram");

    const ddl = exportPgSqlDdl(pgFixture);
    expect(ddl).toContain('CREATE TABLE "app"."order""items"');
    expect(ddl).toContain('CREATE INDEX "idx_first_name" ON "app"."order""items"');
    expect(ddl).toContain("ENABLE ROW LEVEL SECURITY");

    const drizzle = exportPgDrizzle(pgFixture);
    expect(drizzle).toContain("customType");
    expect(drizzle).toContain("// unsupported: geometry(Point,4326)");
    expect(drizzle).toContain("relations(");

    const prisma = exportPgPrisma(pgFixture);
    expect(prisma).toContain('Unsupported("geometry(Point,4326)")');
    expect(prisma).toContain("// unsupported: geometry(Point,4326)");

    const ts = exportPgTypeScript(pgFixture);
    expect(ts).toContain("unknown; // unsupported: geometry(Point,4326)");

    expect(ddl).toMatchSnapshot();
    expect(ts).toMatchSnapshot();
  });
});

describe("mongo exporters", () => {
  it("generates JSON, Markdown, TypeScript, and Mongoose exports", () => {
    expect(exportMongoJson(mongoOverviewFixture, mongoSchemaFixture)).toContain(
      EXPORT_HEADER_TEXT
    );
    expect(exportMongoMarkdown(mongoOverviewFixture, mongoSchemaFixture)).toContain(
      "Inferred Schema: events"
    );

    const ts = exportMongoTypeScript(mongoSchemaFixture);
    expect(ts).toContain("payload?: string | number;");
    expect(ts).toContain("exotic?: unknown; // unsupported: CustomBson");
    expect(ts).toContain("ref: users (inferred, unverified)");

    const mongoose = exportMongoMongoose(mongoSchemaFixture);
    expect(mongoose).toContain("payload: { type: Schema.Types.Mixed, required: false }");
    expect(mongoose).toContain("userId: { type: Schema.Types.ObjectId, required: true }");

    expect(ts).toMatchSnapshot();
    expect(mongoose).toMatchSnapshot();
  });
});

import { describe, expect, it } from "vitest";
import {
  extractMaskedHostFromUri,
  maskHostname,
  preValidateClientUri,
} from "@/features/inspector/client-uri";
import { describeInspectorError } from "@/features/inspector/error-messages";
import { generateCreateTableDdl } from "@/features/inspector/postgres/ddl";
import { computeErdLayout } from "@/features/inspector/postgres/erd-layout";
import type { PgRelation, PgTable } from "@/features/inspector/postgres/types";

describe("inspector client helpers", () => {
  it("pre-validates schemes and masks hostnames without leaking credentials", () => {
    expect(
      preValidateClientUri("postgres", "postgresql://u:p@ep-cool-pooler.us-east-2.aws.neon.tech/db").ok
    ).toBe(true);
    expect(
      preValidateClientUri("postgres", "mongodb+srv://u:p@cluster.mongodb.net/db").ok
    ).toBe(false);
    expect(
      preValidateClientUri("mongo", "mongodb+srv://u:p@cluster0.abc.mongodb.net/db").ok
    ).toBe(true);

    const masked = extractMaskedHostFromUri(
      "postgresql://secret_user:SuperSecretPass@ep-cool-forest-pooler.us-east-2.aws.neon.tech:5432/db"
    );
    expect(masked).toContain(".neon.tech");
    expect(masked).not.toContain("secret_user");
    expect(masked).not.toContain("SuperSecretPass");
    expect(maskHostname("a.b.neon.tech")).toBe("a.….neon.tech");
  });

  it("maps coarse error codes to plain-language guidance", () => {
    expect(describeInspectorError("RATE_LIMITED", 30).guidance).toContain(
      "30 seconds"
    );
    expect(describeInspectorError("HOST_NOT_ALLOWED").title).toContain(
      "blocked"
    );
  });

  it("generates CREATE TABLE DDL preview with constraints and RLS", () => {
    const table: PgTable = {
      schema: "app",
      name: "orders",
      kind: "table",
      comment: null,
      rowEstimate: 10,
      tableBytes: 8192,
      indexBytes: 0,
      totalBytes: 8192,
      rlsEnabled: true,
      columns: [
        {
          name: "id",
          ordinal: 1,
          dataType: "bigint",
          nullable: false,
          defaultValue: null,
          identity: "always",
          generated: null,
          collation: null,
          comment: null,
        },
      ],
      constraints: [
        {
          name: "orders_pkey",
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
      indexes: [],
      triggers: [],
      policies: [],
    };

    const ddl = generateCreateTableDdl(table);
    expect(ddl).toContain('CREATE TABLE "app"."orders"');
    expect(ddl).toContain("GENERATED ALWAYS AS IDENTITY NOT NULL");
    expect(ddl).toContain("ENABLE ROW LEVEL SECURITY");
  });

  it("computes deterministic layered ERD coordinates and filters related tables", () => {
    const makeTable = (name: string): PgTable => ({
      schema: "app",
      name,
      kind: "table",
      comment: null,
      rowEstimate: 0,
      tableBytes: 0,
      indexBytes: 0,
      totalBytes: 0,
      rlsEnabled: false,
      columns: [],
      constraints: [],
      indexes: [],
      triggers: [],
      policies: [],
    });

    const tables = [makeTable("customers"), makeTable("orders"), makeTable("logs")];
    const relations: PgRelation[] = [
      {
        id: "rel1",
        constraintName: "fk_orders_customer",
        fromSchema: "app",
        fromTable: "orders",
        fromColumns: ["customer_id"],
        toSchema: "app",
        toTable: "customers",
        toColumns: ["id"],
        onUpdate: "NO ACTION",
        onDelete: "CASCADE",
      },
    ];

    const full = computeErdLayout(tables, relations);
    const custNode = full.nodes.find((n) => n.id === "app.customers");
    const ordNode = full.nodes.find((n) => n.id === "app.orders");
    expect(custNode?.layer).toBe(0);
    expect(ordNode?.layer).toBe(1);

    const related = computeErdLayout(tables, relations, {
      selectedTableId: "app.orders",
      onlyRelatedToSelected: true,
    });
    expect(related.nodes.map((n) => n.id).sort()).toEqual([
      "app.customers",
      "app.orders",
    ]);
  });
});

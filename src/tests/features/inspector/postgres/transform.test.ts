import { describe, expect, it } from "vitest";
import {
  buildPgSnapshot,
  decodeFkAction,
  decodePolicyCommand,
  decodeTriggerEvents,
  decodeTriggerTiming,
  deriveRelations,
  MAX_PG_COLUMNS,
  MAX_PG_TABLES,
  type RawPgCatalogData,
} from "@/features/inspector/postgres/transform";

function emptyCatalog(): RawPgCatalogData {
  return {
    schemas: [],
    tables: [],
    columns: [],
    constraints: [],
    indexes: [],
    enums: [],
    domains: [],
    extensions: [],
    sequences: [],
    triggers: [],
    policies: [],
  };
}

describe("postgres pure transformers", () => {
  it("transforms fixture catalog rows into a validated PgSnapshot with FK relations", () => {
    const raw: RawPgCatalogData = {
      schemas: [{ name: "app", comment: "App schema" }],
      tables: [
        {
          schema_name: "app",
          table_name: "customers",
          kind: "table",
          comment: "Customers",
          row_estimate: "120",
          table_bytes: "16384",
          index_bytes: "8192",
          total_bytes: "24576",
          rls_enabled: false,
        },
        {
          schema_name: "app",
          table_name: "orders",
          kind: "partitioned_table",
          comment: null,
          row_estimate: "5000",
          table_bytes: "65536",
          index_bytes: "32768",
          total_bytes: "98304",
          rls_enabled: true,
        },
      ],
      columns: [
        {
          schema_name: "app",
          table_name: "customers",
          column_name: "id",
          ordinal: 1,
          data_type: "uuid",
          nullable: false,
          default_value: "gen_random_uuid()",
          identity: null,
          generated: null,
          collation: null,
          comment: null,
        },
        {
          schema_name: "app",
          table_name: "orders",
          column_name: "id",
          ordinal: 1,
          data_type: "bigint",
          nullable: false,
          default_value: null,
          identity: "always",
          generated: null,
          collation: null,
          comment: null,
        },
        {
          schema_name: "app",
          table_name: "orders",
          column_name: "customer_id",
          ordinal: 2,
          data_type: "uuid",
          nullable: false,
          default_value: null,
          identity: null,
          generated: null,
          collation: null,
          comment: "Owner",
        },
      ],
      constraints: [
        {
          schema_name: "app",
          table_name: "orders",
          constraint_name: "orders_customer_fk",
          constraint_type: "FOREIGN KEY",
          definition:
            "FOREIGN KEY (customer_id) REFERENCES app.customers(id) ON DELETE CASCADE",
          columns: ["customer_id"],
          foreign_schema_name: "app",
          foreign_table_name: "customers",
          foreign_columns: ["id"],
          on_update: "a",
          on_delete: "c",
        },
      ],
      indexes: [
        {
          schema_name: "app",
          table_name: "orders",
          index_name: "orders_pkey",
          method: "btree",
          is_unique: true,
          is_primary: true,
          predicate: null,
          size_bytes: "16384",
          columns: ["id"],
        },
      ],
      enums: [
        { schema_name: "app", enum_name: "order_status", values: ["pending", "paid"] },
      ],
      domains: [
        {
          schema_name: "app",
          domain_name: "positive_cents",
          data_type: "integer",
          nullable: false,
          default_value: "0",
        },
      ],
      extensions: [{ schema_name: "public", name: "pgcrypto", version: "1.3" }],
      sequences: [
        {
          schema_name: "app",
          sequence_name: "orders_id_seq",
          data_type: "bigint",
          owned_by_table: "orders",
          owned_by_column: "id",
        },
      ],
      triggers: [
        {
          schema_name: "app",
          table_name: "orders",
          trigger_name: "trg_orders_touch",
          tgtype: 2 | 16, // BEFORE UPDATE
          function_name: "touch_order_fn",
        },
      ],
      policies: [
        {
          schema_name: "app",
          table_name: "orders",
          policy_name: "orders_select_all",
          command: "r",
          permissive: true,
          roles: ["PUBLIC"],
        },
      ],
    };

    const snapshot = buildPgSnapshot(raw, {
      database: "dbscope_sample",
      warnings: [],
      durationMs: 42,
    });

    expect(snapshot.engine).toBe("postgres");
    expect(snapshot.tables).toHaveLength(2);
    expect(snapshot.caps).toEqual({
      maxTables: MAX_PG_TABLES,
      maxColumns: MAX_PG_COLUMNS,
      tableCount: 2,
      columnCount: 3,
      truncated: false,
    });
    expect(snapshot.relations).toEqual([
      {
        id: "app.orders.orders_customer_fk",
        constraintName: "orders_customer_fk",
        fromSchema: "app",
        fromTable: "orders",
        fromColumns: ["customer_id"],
        toSchema: "app",
        toTable: "customers",
        toColumns: ["id"],
        onUpdate: "NO ACTION",
        onDelete: "CASCADE",
      },
    ]);
    expect(snapshot.tables[1]?.triggers[0]).toEqual({
      name: "trg_orders_touch",
      timing: "BEFORE",
      events: ["UPDATE"],
      functionName: "touch_order_fn",
    });
    expect(snapshot.tables[1]?.policies[0]).toEqual({
      name: "orders_select_all",
      command: "SELECT",
      permissive: true,
      roles: ["PUBLIC"],
    });
  });

  it("caps tables at 500 and columns at 5000 and sets truncated=true", () => {
    const raw = emptyCatalog();
    raw.tables = Array.from({ length: MAX_PG_TABLES + 1 }, (_, i) => ({
      schema_name: "public",
      table_name: `t_${i}`,
      kind: "table",
      comment: null,
      row_estimate: 0,
      table_bytes: 0,
      index_bytes: 0,
      total_bytes: 0,
      rls_enabled: false,
    }));
    raw.columns = Array.from({ length: MAX_PG_COLUMNS + 1 }, (_, i) => ({
      schema_name: "public",
      table_name: "t_0",
      column_name: `c_${i}`,
      ordinal: i + 1,
      data_type: "integer",
      nullable: true,
      default_value: null,
      identity: null,
      generated: null,
      collation: null,
      comment: null,
    }));

    const snapshot = buildPgSnapshot(raw, {
      database: "big_db",
      warnings: [],
      durationMs: 10,
    });

    expect(snapshot.caps.truncated).toBe(true);
    expect(snapshot.caps.tableCount).toBe(MAX_PG_TABLES);
    expect(snapshot.caps.columnCount).toBe(MAX_PG_COLUMNS);
    expect(snapshot.warnings).toHaveLength(2);
  });

  it("decodes trigger bitmasks, FK actions, and policy commands", () => {
    expect(decodeTriggerTiming(2 | 4)).toBe("BEFORE");
    expect(decodeTriggerTiming(64 | 4)).toBe("INSTEAD OF");
    expect(decodeTriggerTiming(8)).toBe("AFTER");
    expect(decodeTriggerEvents(4 | 8 | 16 | 32)).toEqual([
      "INSERT",
      "DELETE",
      "UPDATE",
      "TRUNCATE",
    ]);
    expect(decodeFkAction("r")).toBe("RESTRICT");
    expect(decodeFkAction("n")).toBe("SET NULL");
    expect(decodeFkAction("d")).toBe("SET DEFAULT");
    expect(decodePolicyCommand("*")).toBe("ALL");
    expect(decodePolicyCommand("w")).toBe("UPDATE");
    expect(deriveRelations([])).toEqual([]);
  });
});

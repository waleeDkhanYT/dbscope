import "server-only";

export const SQL_SCHEMAS = `
SELECT
  n.nspname AS name,
  pg_catalog.obj_description(n.oid, 'pg_namespace') AS comment
FROM pg_catalog.pg_namespace n
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname;
`;

export const SQL_TABLES = `
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  CASE c.relkind
    WHEN 'r' THEN 'table'
    WHEN 'p' THEN 'partitioned_table'
    WHEN 'v' THEN 'view'
    WHEN 'm' THEN 'materialized_view'
  END AS kind,
  pg_catalog.obj_description(c.oid, 'pg_class') AS comment,
  GREATEST(c.reltuples, 0)::bigint AS row_estimate,
  pg_catalog.pg_table_size(c.oid)::bigint AS table_bytes,
  pg_catalog.pg_indexes_size(c.oid)::bigint AS index_bytes,
  pg_catalog.pg_total_relation_size(c.oid)::bigint AS total_bytes,
  c.relrowsecurity AS rls_enabled
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('r', 'p', 'v', 'm')
  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname, c.relname
LIMIT $1;
`;

export const SQL_COLUMNS = `
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  a.attname AS column_name,
  a.attnum::int AS ordinal,
  pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
  NOT a.attnotnull AS nullable,
  pg_catalog.pg_get_expr(d.adbin, d.adrelid) AS default_value,
  CASE a.attidentity
    WHEN 'a' THEN 'always'
    WHEN 'd' THEN 'by_default'
    ELSE NULL
  END AS identity,
  CASE a.attgenerated
    WHEN 's' THEN 'stored'
    ELSE NULL
  END AS generated,
  col.collname AS collation,
  pg_catalog.col_description(c.oid, a.attnum) AS comment
FROM pg_catalog.pg_attribute a
JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
LEFT JOIN pg_catalog.pg_collation col ON col.oid = a.attcollation AND a.attcollation <> 0
WHERE a.attnum > 0
  AND NOT a.attisdropped
  AND c.relkind IN ('r', 'p', 'v', 'm')
  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname, c.relname, a.attnum
LIMIT $1;
`;

export const SQL_CONSTRAINTS = `
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  con.conname AS constraint_name,
  CASE con.contype
    WHEN 'p' THEN 'PRIMARY KEY'
    WHEN 'f' THEN 'FOREIGN KEY'
    WHEN 'u' THEN 'UNIQUE'
    WHEN 'c' THEN 'CHECK'
    WHEN 'x' THEN 'EXCLUSION'
  END AS constraint_type,
  pg_catalog.pg_get_constraintdef(con.oid, true) AS definition,
  COALESCE(
    ARRAY(
      SELECT a.attname::text
      FROM unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord)
      JOIN pg_catalog.pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum
      ORDER BY k.ord
    ),
    ARRAY[]::text[]
  ) AS columns,
  fn.nspname AS foreign_schema_name,
  fc.relname AS foreign_table_name,
  COALESCE(
    ARRAY(
      SELECT fa.attname::text
      FROM unnest(con.confkey) WITH ORDINALITY AS fk(attnum, ord)
      JOIN pg_catalog.pg_attribute fa ON fa.attrelid = con.confrelid AND fa.attnum = fk.attnum
      ORDER BY fk.ord
    ),
    ARRAY[]::text[]
  ) AS foreign_columns,
  con.confupdtype::text AS on_update,
  con.confdeltype::text AS on_delete
FROM pg_catalog.pg_constraint con
JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_catalog.pg_class fc ON fc.oid = con.confrelid
LEFT JOIN pg_catalog.pg_namespace fn ON fn.oid = fc.relnamespace
WHERE con.contype IN ('p', 'f', 'u', 'c', 'x')
  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname, c.relname, con.conname;
`;

export const SQL_INDEXES = `
SELECT
  n.nspname AS schema_name,
  t.relname AS table_name,
  i.relname AS index_name,
  am.amname AS method,
  idx.indisunique AS is_unique,
  idx.indisprimary AS is_primary,
  pg_catalog.pg_get_expr(idx.indpred, idx.indrelid) AS predicate,
  pg_catalog.pg_relation_size(i.oid)::bigint AS size_bytes,
  COALESCE(
    ARRAY(
      SELECT COALESCE(a.attname::text, '(expr)')
      FROM unnest(idx.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
      LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
      ORDER BY k.ord
    ),
    ARRAY[]::text[]
  ) AS columns
FROM pg_catalog.pg_index idx
JOIN pg_catalog.pg_class i ON i.oid = idx.indexrelid
JOIN pg_catalog.pg_class t ON t.oid = idx.indrelid
JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
JOIN pg_catalog.pg_am am ON am.oid = i.relam
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname, t.relname, i.relname;
`;

export const SQL_ENUMS = `
SELECT
  n.nspname AS schema_name,
  t.typname AS enum_name,
  ARRAY_AGG(e.enumlabel::text ORDER BY e.enumsortorder) AS values
FROM pg_catalog.pg_type t
JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
JOIN pg_catalog.pg_enum e ON e.enumtypid = t.oid
WHERE t.typtype = 'e'
  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
GROUP BY n.nspname, t.typname
ORDER BY n.nspname, t.typname;
`;

export const SQL_DOMAINS = `
SELECT
  n.nspname AS schema_name,
  t.typname AS domain_name,
  pg_catalog.format_type(t.typbasetype, t.typtypmod) AS data_type,
  NOT t.typnotnull AS nullable,
  t.typdefault AS default_value
FROM pg_catalog.pg_type t
JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
WHERE t.typtype = 'd'
  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname, t.typname;
`;

export const SQL_EXTENSIONS = `
SELECT
  n.nspname AS schema_name,
  e.extname AS name,
  e.extversion AS version
FROM pg_catalog.pg_extension e
JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
ORDER BY e.extname;
`;

export const SQL_SEQUENCES = `
SELECT
  n.nspname AS schema_name,
  c.relname AS sequence_name,
  pg_catalog.format_type(s.seqtypid, NULL) AS data_type,
  tc.relname AS owned_by_table,
  a.attname AS owned_by_column
FROM pg_catalog.pg_sequence s
JOIN pg_catalog.pg_class c ON c.oid = s.seqrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_catalog.pg_depend d
  ON d.objid = c.oid
  AND d.classid = 'pg_catalog.pg_class'::regclass
  AND d.refclassid = 'pg_catalog.pg_class'::regclass
  AND d.deptype = 'a'
LEFT JOIN pg_catalog.pg_class tc ON tc.oid = d.refobjid
LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid = tc.oid AND a.attnum = d.refobjsubid
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname, c.relname;
`;

// Only reads trigger metadata and function name (never pg_proc.prosrc).
export const SQL_TRIGGERS = `
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  tg.tgname AS trigger_name,
  tg.tgtype::int AS tgtype,
  p.proname AS function_name
FROM pg_catalog.pg_trigger tg
JOIN pg_catalog.pg_class c ON c.oid = tg.tgrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_proc p ON p.oid = tg.tgfoid
WHERE NOT tg.tgisinternal
  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname, c.relname, tg.tgname;
`;

// Only reads policy names, commands, and roles (never policy expressions).
export const SQL_POLICIES = `
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  pol.polname AS policy_name,
  pol.polcmd::text AS command,
  pol.polpermissive AS permissive,
  COALESCE(
    ARRAY(
      SELECT CASE WHEN r_oid = 0 THEN 'PUBLIC' ELSE r.rolname::text END
      FROM unnest(pol.polroles) AS r_oid
      LEFT JOIN pg_catalog.pg_roles r ON r.oid = r_oid
    ),
    ARRAY['PUBLIC']::text[]
  ) AS roles
FROM pg_catalog.pg_policy pol
JOIN pg_catalog.pg_class c ON c.oid = pol.polrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname, c.relname, pol.polname;
`;

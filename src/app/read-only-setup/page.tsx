import Link from "next/link";
import { AppShell, CodeBlock, PageHeader } from "@/components/layout";

const PG_READONLY_SNIPPET = `-- Example to adapt: replace database, schema, role name, and password.
-- Rotate or drop this role after completing your inspection if temporary.

CREATE ROLE dbscope_readonly WITH LOGIN PASSWORD 'replace-with-strong-random-password';

GRANT CONNECT ON DATABASE your_database TO dbscope_readonly;

-- Repeat for each schema you want to inspect (e.g. public, app):
GRANT USAGE ON SCHEMA public TO dbscope_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO dbscope_readonly;

-- Optional: grant metadata/read access on future tables created by the owner role:
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT ON TABLES TO dbscope_readonly;`;

const MONGO_READONLY_SNIPPET = `// Example to adapt in mongosh: replace database name, username, and password.
// Rotate or drop this user after completing your inspection if temporary.

use("your_database");

db.createUser({
  user: "dbscope_readonly",
  pwd: "replace-with-strong-random-password",
  roles: [
    { role: "read", db: "your_database" }
  ]
});`;

export default function ReadOnlySetupPage() {
  return (
    <AppShell className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="Read-only database setup"
        description="Examples to adapt before connecting a target database to dbscope."
        actions={
          <Link
            href="/inspector"
            className="rounded-[4px] border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            Back to Inspector
          </Link>
        }
      />

      <div className="rounded-[6px] border border-border bg-surface p-4 text-sm text-muted-foreground">
        Always create a dedicated, least-privilege read-only user for
        introspection. Never paste an admin or owner connection string, and
        rotate the password (or drop the temporary user) afterward.
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">
          PostgreSQL (Neon / standard Postgres)
        </h2>
        <p className="text-xs text-muted-foreground">
          Example snippet to adapt. Grants login, connect, schema usage, and
          table select so system catalogs and table metadata can be read
          read-only.
        </p>
        <CodeBlock language="sql" code={PG_READONLY_SNIPPET} />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">
          MongoDB (Atlas or self-managed)
        </h2>
        <p className="text-xs text-muted-foreground">
          Example snippet to adapt. Grants the built-in{" "}
          <code className="font-mono text-foreground">read</code> role scoped to
          a single database.
        </p>
        <CodeBlock language="javascript" code={MONGO_READONLY_SNIPPET} />
        <div className="rounded-[6px] border border-border bg-surface p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">MongoDB Atlas UI path</p>
          <p className="mt-1">
            Project → Security → Database Access → Add New Database User →
            Password authentication → Built-in Role:{" "}
            <span className="font-mono text-foreground">
              Only read any database
            </span>{" "}
            or Specific Privileges →{" "}
            <span className="font-mono text-foreground">read</span> on a single
            target database. Rotate or remove the user afterward.
          </p>
        </div>
      </section>
    </AppShell>
  );
}

import * as React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { EngineBadge } from "@/components/layout";
import { LoginForm } from "@/features/auth/components/login-form";
import { resolveAuthFlowStep } from "@/features/auth/flow";
import { auth } from "@/server/auth";

function SchemaSchematic() {
  return (
    <svg
      role="img"
      aria-label="Read-only database introspection schematic"
      viewBox="0 0 420 200"
      className="w-full max-w-[420px] rounded-[6px] border border-border bg-background"
    >
      {/* Subtle 1px grid lines */}
      <line x1="0" y1="50" x2="420" y2="50" stroke="var(--border)" strokeWidth="1" strokeDasharray="3 3" />
      <line x1="0" y1="100" x2="420" y2="100" stroke="var(--border)" strokeWidth="1" strokeDasharray="3 3" />
      <line x1="0" y1="150" x2="420" y2="150" stroke="var(--border)" strokeWidth="1" strokeDasharray="3 3" />

      {/* Left node: Ephemeral Request */}
      <rect x="24" y="58" width="112" height="84" rx="4" fill="var(--surface)" stroke="var(--border)" strokeWidth="1" />
      <rect x="24" y="58" width="112" height="22" rx="4" fill="var(--muted)" />
      <text x="34" y="73" fontSize="10" fontWeight="600" fill="var(--foreground)" fontFamily="var(--font-mono)">
        TLS POST
      </text>
      <text x="34" y="98" fontSize="9.5" fill="var(--muted-foreground)" fontFamily="var(--font-mono)">
        URI in memory
      </text>
      <text x="34" y="114" fontSize="9.5" fill="var(--muted-foreground)" fontFamily="var(--font-mono)">
        No persistence
      </text>
      <text x="34" y="130" fontSize="9.5" fill="var(--accent)" fontFamily="var(--font-mono)">
        SSRF + DNS pin
      </text>

      {/* Connector 1 */}
      <line x1="136" y1="100" x2="168" y2="100" stroke="var(--accent)" strokeWidth="1.5" />
      <polygon points="168,96 175,100 168,104" fill="var(--accent)" />

      {/* Center node: Read-Only Engine */}
      <rect x="176" y="58" width="104" height="84" rx="4" fill="var(--surface)" stroke="var(--accent)" strokeWidth="1" />
      <rect x="176" y="58" width="104" height="22" rx="4" fill="var(--accent)" />
      <text x="186" y="73" fontSize="10" fontWeight="600" fill="var(--accent-foreground)" fontFamily="var(--font-mono)">
        READ ONLY
      </text>
      <text x="186" y="98" fontSize="9.5" fill="var(--foreground)" fontFamily="var(--font-mono)">
        pg_catalog
      </text>
      <text x="186" y="114" fontSize="9.5" fill="var(--foreground)" fontFamily="var(--font-mono)">
        $sample (cap)
      </text>
      <text x="186" y="130" fontSize="9.5" fill="var(--muted-foreground)" fontFamily="var(--font-mono)">
        ROLLBACK
      </text>

      {/* Connector 2 */}
      <line x1="280" y1="100" x2="304" y2="100" stroke="var(--accent)" strokeWidth="1.5" />
      <polygon points="304,96 311,100 304,104" fill="var(--accent)" />

      {/* Right node: Output */}
      <rect x="312" y="42" width="84" height="116" rx="4" fill="var(--surface)" stroke="var(--border)" strokeWidth="1" />
      <rect x="312" y="42" width="84" height="22" rx="4" fill="var(--muted)" />
      <text x="320" y="57" fontSize="10" fontWeight="600" fill="var(--foreground)" fontFamily="var(--font-mono)">
        OUTPUT
      </text>
      <text x="320" y="80" fontSize="9.5" fill="var(--foreground)" fontFamily="var(--font-mono)">
        Schemas
      </text>
      <text x="320" y="96" fontSize="9.5" fill="var(--foreground)" fontFamily="var(--font-mono)">
        ERD Graph
      </text>
      <text x="320" y="112" fontSize="9.5" fill="var(--foreground)" fontFamily="var(--font-mono)">
        SQL DDL
      </text>
      <text x="320" y="128" fontSize="9.5" fill="var(--foreground)" fontFamily="var(--font-mono)">
        Drizzle
      </text>
      <text x="320" y="144" fontSize="9.5" fill="var(--foreground)" fontFamily="var(--font-mono)">
        TypeScript
      </text>
    </svg>
  );
}

async function LoginGate() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) {
    const nextStep = resolveAuthFlowStep({
      isAuthenticated: true,
      hasTwoFactorChallenge: false,
      banned: Boolean(session.user.banned),
      mustChangePassword: Boolean(session.user.mustChangePassword),
      twoFactorEnabled: Boolean(session.user.twoFactorEnabled),
      role: session.user.role,
    });
    if (nextStep.redirectTo !== "/login") {
      redirect(nextStep.redirectTo);
    }
  }

  return (
    <div className="grid min-h-[calc(100vh-3rem)] grid-cols-1 lg:grid-cols-2">
      {/* Left half: Visual schematic & factual product overview */}
      <section
        aria-label="About dbscope"
        className="flex flex-col justify-between border-b border-border bg-surface p-6 sm:p-10 lg:border-r lg:border-b-0"
      >
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center space-y-6">
          <div className="flex items-center gap-2">
            <EngineBadge engine="postgres" />
            <EngineBadge engine="mongo" />
            <span className="font-mono text-xs text-muted-foreground">
              Metadata-only inspector
            </span>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Read-only database introspection
            </h2>
            <p className="text-sm text-muted-foreground">
              Inspect PostgreSQL and MongoDB schemas, constraints, indexes,
              relations, and inferred document structures without storing target
              credentials.
            </p>
          </div>

          <SchemaSchematic />

          <dl className="divide-y divide-border rounded-[6px] border border-border bg-background text-xs">
            <div className="flex items-center justify-between px-3 py-2">
              <dt className="text-muted-foreground">Credentials</dt>
              <dd className="font-mono text-foreground">
                Single-request in-memory only
              </dd>
            </div>
            <div className="flex items-center justify-between px-3 py-2">
              <dt className="text-muted-foreground">Execution</dt>
              <dd className="font-mono text-foreground">
                BEGIN READ ONLY / capped $sample
              </dd>
            </div>
            <div className="flex items-center justify-between px-3 py-2">
              <dt className="text-muted-foreground">Access control</dt>
              <dd className="font-mono text-foreground">
                Mandatory TOTP 2FA + role guards
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Right half: Sign-in form */}
      <section
        aria-label="Sign in"
        className="flex items-center justify-center bg-background p-6 sm:p-10"
      >
        <div className="w-full max-w-sm rounded-[6px] border border-border bg-surface p-6">
          <LoginForm />
        </div>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={null}>
      <LoginGate />
    </React.Suspense>
  );
}

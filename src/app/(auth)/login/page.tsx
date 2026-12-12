import * as React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Braces, LockKeyhole, ShieldCheck } from "lucide-react";
import { EngineBadge } from "@/components/layout";
import { LoginForm } from "@/features/auth/components/login-form";
import { resolveAuthFlowStep } from "@/features/auth/flow";
import { auth } from "@/server/auth";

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
    <div className="grid min-h-[calc(100dvh-57px)] grid-cols-1 lg:grid-cols-2">
      {/* Left half: Clean product overview & security guarantees */}
      <section
        aria-label="About dbscope"
        className="relative flex flex-col justify-center overflow-hidden border-b border-border bg-gradient-to-br from-surface via-surface to-accent/[0.07] px-6 py-8 sm:px-10 lg:border-r lg:border-b-0 lg:px-12 lg:py-8 xl:px-16"
      >
        <div className="mx-auto w-full max-w-lg space-y-5 lg:space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <EngineBadge engine="postgres" />
            <EngineBadge engine="mongo" />
            <span className="rounded-full border border-border bg-background px-3 py-0.5 text-xs font-medium text-muted-foreground">
              Zero-persistence inspector
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Inspect schemas safely, without storing credentials.
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              Explore PostgreSQL catalogs and MongoDB collections in read-only
              mode with automatic ERD graphs, field inference, and clean schema
              exports.
            </p>
          </div>

          <div className="grid gap-2.5 sm:gap-3">
            <div className="flex items-start gap-3 rounded-xl border border-border bg-background/80 p-3.5 shadow-xs">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent">
                <LockKeyhole className="size-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Ephemeral in-memory URIs
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  Connection strings are used for a single request, never
                  persisted to disk, and auto-cleared on idle.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-border bg-background/80 p-3.5 shadow-xs">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent">
                <ShieldCheck className="size-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Read-only &amp; SSRF guarded
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  DNS pinning, TLS verification, read-only transactions, and
                  mandatory TOTP 2FA on every account.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-border bg-background/80 p-3.5 shadow-xs">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent">
                <Braces className="size-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Instant developer exports
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  Generate SQL DDL, Drizzle, Prisma, TypeScript, and Mongoose
                  definitions directly from live metadata.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Right half: Sign-in form */}
      <section
        aria-label="Sign in"
        className="flex items-center justify-center bg-background px-6 py-8 sm:px-10 lg:py-8"
      >
        <div className="w-full max-w-[420px] rounded-2xl border border-border bg-surface p-7 shadow-sm sm:p-8">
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

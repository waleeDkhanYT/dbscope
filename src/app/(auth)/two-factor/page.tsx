import * as React from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/layout";
import { TwoFactorForm } from "@/features/auth/components/two-factor-form";
import { resolveAuthFlowStep } from "@/features/auth/flow";
import { auth } from "@/server/auth";

const TWO_FACTOR_COOKIE_NAMES = [
  "__Host-dbscope.two_factor",
  "dbscope.two_factor",
] as const;

async function TwoFactorGate() {
  const [hdrs, cookieStore] = await Promise.all([headers(), cookies()]);
  const session = await auth.api.getSession({ headers: hdrs });
  const hasTwoFactorChallenge = TWO_FACTOR_COOKIE_NAMES.some((name) =>
    Boolean(cookieStore.get(name)?.value)
  );

  if (session) {
    const nextStep = resolveAuthFlowStep({
      isAuthenticated: true,
      hasTwoFactorChallenge,
      banned: Boolean(session.user.banned),
      mustChangePassword: Boolean(session.user.mustChangePassword),
      twoFactorEnabled: Boolean(session.user.twoFactorEnabled),
      email: session.user.email,
      role: session.user.role,
    });
    if (nextStep.redirectTo !== "/two-factor") {
      redirect(nextStep.redirectTo);
    }
  } else if (!hasTwoFactorChallenge) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-border bg-surface p-8 shadow-sm">
        <BrandLogo size="md" subtitle="Two-factor verification" />
        <TwoFactorForm />
      </div>
    </div>
  );
}

export default function TwoFactorPage() {
  return (
    <React.Suspense fallback={null}>
      <TwoFactorGate />
    </React.Suspense>
  );
}

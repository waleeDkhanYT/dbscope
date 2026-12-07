import * as React from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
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
      role: session.user.role,
    });
    if (nextStep.redirectTo !== "/two-factor") {
      redirect(nextStep.redirectTo);
    }
  } else if (!hasTwoFactorChallenge) {
    redirect("/login");
  }

  return (
    <div className="mx-auto w-full max-w-md px-4 pt-10">
      <div className="rounded-[6px] border border-border bg-surface p-6">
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

import * as React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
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
    });
    if (nextStep.redirectTo !== "/login") {
      redirect(nextStep.redirectTo);
    }
  }

  return (
    <div className="rounded-[6px] border border-border bg-surface p-6">
      <LoginForm />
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

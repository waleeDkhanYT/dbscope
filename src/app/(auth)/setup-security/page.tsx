import * as React from "react";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/layout";
import { SetupSecurityFlow } from "@/features/auth/components/setup-security-flow";
import { resolveAuthFlowStep } from "@/features/auth/flow";
import { AuthGuardError, requireSession } from "@/server/auth";

async function SetupSecurityGate() {
  let session;
  try {
    session = await requireSession();
  } catch (err) {
    if (err instanceof AuthGuardError) {
      redirect("/login");
    }
    redirect("/login");
  }

  const nextStep = resolveAuthFlowStep({
    isAuthenticated: true,
    hasTwoFactorChallenge: false,
    banned: Boolean(session.user.banned),
    mustChangePassword: Boolean(session.user.mustChangePassword),
    twoFactorEnabled: Boolean(session.user.twoFactorEnabled),
    email: session.user.email,
    role: session.user.role,
  });

  if (nextStep.redirectTo !== "/setup-security") {
    redirect(nextStep.redirectTo);
  }

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-border bg-surface p-8 shadow-sm">
        <BrandLogo size="md" subtitle="Security onboarding" />
        <SetupSecurityFlow
          initialStep={nextStep.securityStep}
          userEmail={session.user.email}
          userRole={session.user.role}
        />
      </div>
    </div>
  );
}

export default function SetupSecurityPage() {
  return (
    <React.Suspense fallback={null}>
      <SetupSecurityGate />
    </React.Suspense>
  );
}

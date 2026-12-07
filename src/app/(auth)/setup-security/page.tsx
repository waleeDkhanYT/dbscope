import * as React from "react";
import { redirect } from "next/navigation";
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
    role: session.user.role,
  });

  if (nextStep.redirectTo !== "/setup-security") {
    redirect(nextStep.redirectTo);
  }

  return (
    <div className="mx-auto w-full max-w-md px-4 pt-10">
      <div className="rounded-[6px] border border-border bg-surface p-6">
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

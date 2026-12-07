export interface AuthFlowInput {
  isAuthenticated: boolean;
  hasTwoFactorChallenge: boolean;
  banned: boolean;
  mustChangePassword: boolean;
  twoFactorEnabled: boolean;
  role?: string | null;
}

export type AuthFlowStep =
  | { step: "login"; redirectTo: "/login" }
  | { step: "two_factor_verify"; redirectTo: "/two-factor" }
  | {
      step: "change_password";
      redirectTo: "/setup-security";
      securityStep: 1;
    }
  | {
      step: "enroll_two_factor";
      redirectTo: "/setup-security";
      securityStep: 2;
    }
  | { step: "ready"; redirectTo: "/inspector" | "/admin" };

export function resolveAuthFlowStep(state: AuthFlowInput): AuthFlowStep {
  if (!state.isAuthenticated) {
    if (state.hasTwoFactorChallenge) {
      return { step: "two_factor_verify", redirectTo: "/two-factor" };
    }
    return { step: "login", redirectTo: "/login" };
  }

  if (state.banned) {
    return { step: "login", redirectTo: "/login" };
  }

  if (state.mustChangePassword) {
    return {
      step: "change_password",
      redirectTo: "/setup-security",
      securityStep: 1,
    };
  }

  if (!state.twoFactorEnabled) {
    return {
      step: "enroll_two_factor",
      redirectTo: "/setup-security",
      securityStep: 2,
    };
  }

  return {
    step: "ready",
    redirectTo: state.role === "super_admin" ? "/admin" : "/inspector",
  };
}

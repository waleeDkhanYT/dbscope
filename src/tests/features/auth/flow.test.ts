import { describe, expect, it } from "vitest";
import { resolveAuthFlowStep } from "@/features/auth/flow";

describe("resolveAuthFlowStep", () => {
  it("redirects unauthenticated users without 2FA challenge to /login", () => {
    expect(
      resolveAuthFlowStep({
        isAuthenticated: false,
        hasTwoFactorChallenge: false,
        banned: false,
        mustChangePassword: false,
        twoFactorEnabled: false,
      })
    ).toEqual({ step: "login", redirectTo: "/login" });
  });

  it("redirects unauthenticated users with 2FA challenge to /two-factor", () => {
    expect(
      resolveAuthFlowStep({
        isAuthenticated: false,
        hasTwoFactorChallenge: true,
        banned: false,
        mustChangePassword: false,
        twoFactorEnabled: true,
      })
    ).toEqual({ step: "two_factor_verify", redirectTo: "/two-factor" });
  });

  it("redirects banned users to /login even if authenticated", () => {
    expect(
      resolveAuthFlowStep({
        isAuthenticated: true,
        hasTwoFactorChallenge: false,
        banned: true,
        mustChangePassword: false,
        twoFactorEnabled: true,
      })
    ).toEqual({ step: "login", redirectTo: "/login" });
  });

  it("forces step 1 password change before 2FA enrollment", () => {
    expect(
      resolveAuthFlowStep({
        isAuthenticated: true,
        hasTwoFactorChallenge: false,
        banned: false,
        mustChangePassword: true,
        twoFactorEnabled: false,
      })
    ).toEqual({
      step: "change_password",
      redirectTo: "/setup-security",
      securityStep: 1,
    });
  });

  it("forces step 2 TOTP enrollment when password is changed but 2FA is not enrolled", () => {
    expect(
      resolveAuthFlowStep({
        isAuthenticated: true,
        hasTwoFactorChallenge: false,
        banned: false,
        mustChangePassword: false,
        twoFactorEnabled: false,
      })
    ).toEqual({
      step: "enroll_two_factor",
      redirectTo: "/setup-security",
      securityStep: 2,
    });
  });

  it("allows 2FA-exempt user@dbscope.com into /inspector without 2FA", () => {
    expect(
      resolveAuthFlowStep({
        isAuthenticated: true,
        hasTwoFactorChallenge: false,
        banned: false,
        mustChangePassword: false,
        twoFactorEnabled: false,
        email: "user@dbscope.com",
        role: "user",
      })
    ).toEqual({ step: "ready", redirectTo: "/inspector" });
  });

  it("allows ready users into /inspector and ready super_admin into /admin", () => {
    expect(
      resolveAuthFlowStep({
        isAuthenticated: true,
        hasTwoFactorChallenge: false,
        banned: false,
        mustChangePassword: false,
        twoFactorEnabled: true,
      })
    ).toEqual({ step: "ready", redirectTo: "/inspector" });

    expect(
      resolveAuthFlowStep({
        isAuthenticated: true,
        hasTwoFactorChallenge: false,
        banned: false,
        mustChangePassword: false,
        twoFactorEnabled: true,
        role: "super_admin",
      })
    ).toEqual({ step: "ready", redirectTo: "/admin" });
  });
});

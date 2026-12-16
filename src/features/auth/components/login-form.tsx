"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { BrandLogo } from "@/components/layout/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { authClient } from "@/features/auth/client";
import { resolveAuthFlowStep } from "@/features/auth/flow";
import { loginSchema } from "@/features/auth/schemas";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);

  React.useEffect(() => {
    router.prefetch("/two-factor");
  }, [router]);

  const handleSubmit = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setError(null);

      const parsed = loginSchema.safeParse({ email, password });
      if (!parsed.success) {
        setError("Invalid credentials");
        return;
      }

      setIsPending(true);
      try {
        const signInResult = await authClient.signIn.email({
          email: parsed.data.email,
          password: parsed.data.password,
        });

        setPassword("");

        if (signInResult.error) {
          setError("Invalid credentials");
          return;
        }

        const data = signInResult.data as {
          twoFactorRedirect?: boolean;
          user?: {
            banned?: boolean | null;
            mustChangePassword?: boolean | null;
            twoFactorEnabled?: boolean | null;
            email?: string | null;
            role?: string | null;
          };
        } | null;
        if (data?.twoFactorRedirect) {
          router.replace("/two-factor");
          return;
        }

        const user =
          data?.user ?? (await authClient.getSession()).data?.user;
        const nextStep = resolveAuthFlowStep({
          isAuthenticated: Boolean(user),
          hasTwoFactorChallenge: false,
          banned: Boolean(user?.banned),
          mustChangePassword: Boolean(user?.mustChangePassword),
          twoFactorEnabled: Boolean(user?.twoFactorEnabled),
          email: user?.email,
          role: user?.role,
        });

        router.replace(nextStep.redirectTo);
      } catch {
        setPassword("");
        setError("Invalid credentials");
      } finally {
        setIsPending(false);
      }
    },
    [email, password, router]
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <div className="space-y-3">
        <BrandLogo size="md" subtitle="Read-only database inspector" />
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            Sign in to your account
          </h2>
          <p className="text-sm text-muted-foreground">
            Enter your workspace email and password to continue.
          </p>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-lg border border-danger/35 bg-danger/8 px-3.5 py-2.5 text-sm text-danger"
        >
          {error}
        </div>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="login-email">Email</Label>
        <Input
          id="login-email"
          name="email"
          type="email"
          autoComplete="username"
          required
          disabled={isPending}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@company.com"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="login-password">Password</Label>
        <PasswordInput
          id="login-password"
          name="password"
          autoComplete="current-password"
          required
          disabled={isPending}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your password"
        />
      </div>

      <Button type="submit" size="lg" disabled={isPending} className="w-full">
        {isPending ? "Signing in..." : "Sign in"}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        Need a password or 2FA reset? Contact your administrator.
      </p>
    </form>
  );
}

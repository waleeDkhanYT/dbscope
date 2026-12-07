"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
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

        const data = signInResult.data as { twoFactorRedirect?: boolean } | null;
        if (data?.twoFactorRedirect) {
          router.replace("/two-factor");
          router.refresh();
          return;
        }

        const sessionResult = await authClient.getSession();
        const user = sessionResult.data?.user;
        const nextStep = resolveAuthFlowStep({
          isAuthenticated: Boolean(user),
          hasTwoFactorChallenge: false,
          banned: Boolean(user?.banned),
          mustChangePassword: Boolean(user?.mustChangePassword),
          twoFactorEnabled: Boolean(user?.twoFactorEnabled),
          role: user?.role,
        });

        router.replace(nextStep.redirectTo);
        router.refresh();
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
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div className="space-y-1">
        <h1 className="font-mono text-base font-semibold tracking-tight text-foreground">
          dbscope
        </h1>
        <p className="text-sm text-muted-foreground">
          Connection strings are used for a single request and are never stored.
        </p>
      </div>

      {error ? (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-[4px] border border-danger/40 bg-surface px-3 py-2 text-sm text-danger"
        >
          {error}
        </div>
      ) : null}

      <div className="space-y-1.5">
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

      <div className="space-y-1.5">
        <Label htmlFor="login-password">Password</Label>
        <PasswordInput
          id="login-password"
          name="password"
          autoComplete="current-password"
          required
          disabled={isPending}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>

      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? "Signing in..." : "Sign in"}
      </Button>

      <p className="text-xs text-muted-foreground">
        Contact your administrator to reset your password.
      </p>
    </form>
  );
}

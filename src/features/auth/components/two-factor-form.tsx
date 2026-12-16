"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/features/auth/client";
import { resolveAuthFlowStep } from "@/features/auth/flow";
import { backupCodeSchema, totpCodeSchema } from "@/features/auth/schemas";

export function TwoFactorForm() {
  const router = useRouter();
  const [mode, setMode] = React.useState<"totp" | "backup">("totp");
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);

  React.useEffect(() => {
    router.prefetch("/inspector");
  }, [router]);

  const handleSubmit = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setError(null);

      const parsed =
        mode === "totp"
          ? totpCodeSchema.safeParse({ code })
          : backupCodeSchema.safeParse({ code });

      if (!parsed.success) {
        setError(
          parsed.error.issues[0]?.message ?? "Invalid verification code."
        );
        return;
      }

      setIsPending(true);
      try {
        const result =
          mode === "totp"
            ? await authClient.twoFactor.verifyTotp({ code: parsed.data.code })
            : await authClient.twoFactor.verifyBackupCode({
                code: parsed.data.code,
              });

        setCode("");

        if (result.error) {
          setError("Invalid verification code.");
          return;
        }

        const resultData = result.data as {
          user?: {
            banned?: boolean | null;
            mustChangePassword?: boolean | null;
            twoFactorEnabled?: boolean | null;
            email?: string | null;
            role?: string | null;
          };
        } | null;
        const user =
          resultData?.user ?? (await authClient.getSession()).data?.user;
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
        setCode("");
        setError("Invalid verification code.");
      } finally {
        setIsPending(false);
      }
    },
    [code, mode, router]
  );

  const handleBackToLogin = React.useCallback(async () => {
    setIsPending(true);
    try {
      await authClient.signOut();
    } finally {
      router.replace("/login");
      router.refresh();
      setIsPending(false);
    }
  }, [router]);

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div className="space-y-1">
        <h1 className="text-base font-semibold tracking-tight text-foreground">
          Two-factor verification
        </h1>
        <p className="text-sm text-muted-foreground">
          {mode === "totp"
            ? "Enter the 6-digit code from your authenticator app."
            : "Enter one of your single-use backup codes."}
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
        <Label htmlFor="two-factor-code">
          {mode === "totp" ? "Authentication code" : "Backup code"}
        </Label>
        <Input
          id="two-factor-code"
          name="code"
          type="text"
          inputMode={mode === "totp" ? "numeric" : "text"}
          autoComplete="one-time-code"
          required
          disabled={isPending}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={mode === "totp" ? "000000" : "xxxxx-xxxxx"}
          className="font-mono tracking-wider"
        />
      </div>

      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? "Verifying..." : "Verify"}
      </Button>

      <div className="flex items-center justify-between pt-1 text-xs">
        <button
          type="button"
          disabled={isPending}
          onClick={() => {
            setMode(mode === "totp" ? "backup" : "totp");
            setCode("");
            setError(null);
          }}
          className="cursor-pointer text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:rounded-[4px] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {mode === "totp"
            ? "Use a backup code instead"
            : "Use authenticator app"}
        </button>

        <button
          type="button"
          disabled={isPending}
          onClick={handleBackToLogin}
          className="cursor-pointer text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:rounded-[4px] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          Back to sign in
        </button>
      </div>
    </form>
  );
}

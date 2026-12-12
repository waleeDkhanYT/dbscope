"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Download } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { authClient } from "@/features/auth/client";
import { changePasswordSchema, totpCodeSchema } from "@/features/auth/schemas";

type SetupPhase =
  | "change_password"
  | "start_totp"
  | "verify_totp"
  | "save_backup_codes";

function extractTotpSecret(totpUri: string): string {
  try {
    return new URL(totpUri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

export function SetupSecurityFlow({
  initialStep,
  userEmail,
  userRole,
}: {
  initialStep: 1 | 2;
  userEmail: string;
  userRole?: string | null;
}) {
  const router = useRouter();
  const [phase, setPhase] = React.useState<SetupPhase>(
    initialStep === 1 ? "change_password" : "start_totp"
  );
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);

  // Step 1 state
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");

  // Step 2 state
  const [enablePassword, setEnablePassword] = React.useState("");
  const [totpUri, setTotpUri] = React.useState("");
  const [totpCode, setTotpCode] = React.useState("");
  const [backupCodes, setBackupCodes] = React.useState<string[]>([]);
  const [savedConfirmed, setSavedConfirmed] = React.useState(false);
  const [copiedCodes, setCopiedCodes] = React.useState(false);

  const startTotpEnrollment = React.useCallback(async (password: string) => {
    const result = await authClient.twoFactor.enable({
      password,
      method: "totp",
    });
    setEnablePassword("");

    if (result.error || !result.data || !("totpURI" in result.data)) {
      setError(
        result.error?.message ??
          "Unable to initialize two-factor authentication."
      );
      return false;
    }

    setTotpUri(result.data.totpURI);
    setBackupCodes(result.data.backupCodes);
    setPhase("verify_totp");
    return true;
  }, []);

  const handleChangePassword = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setError(null);

      const parsed = changePasswordSchema.safeParse({
        currentPassword,
        newPassword,
        confirmPassword,
      });

      if (!parsed.success) {
        setError(
          parsed.error.issues[0]?.message ?? "Check your password inputs."
        );
        return;
      }

      if (
        parsed.data.newPassword.trim().toLowerCase() ===
        userEmail.trim().toLowerCase()
      ) {
        setError("Password must not match your email address.");
        return;
      }

      setIsPending(true);
      try {
        const result = await authClient.changePassword({
          currentPassword: parsed.data.currentPassword,
          newPassword: parsed.data.newPassword,
          revokeOtherSessions: true,
        });

        setCurrentPassword("");
        setConfirmPassword("");

        if (result.error) {
          setNewPassword("");
          setError(result.error.message ?? "Unable to update password.");
          return;
        }

        const started = await startTotpEnrollment(parsed.data.newPassword);
        setNewPassword("");
        if (!started) {
          setPhase("start_totp");
        }
      } catch {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setError("Unable to update password.");
      } finally {
        setIsPending(false);
      }
    },
    [
      confirmPassword,
      currentPassword,
      newPassword,
      startTotpEnrollment,
      userEmail,
    ]
  );

  const handleStartTotpSubmit = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setError(null);
      if (!enablePassword) {
        setError("Enter your password to continue.");
        return;
      }
      setIsPending(true);
      try {
        await startTotpEnrollment(enablePassword);
      } finally {
        setIsPending(false);
      }
    },
    [enablePassword, startTotpEnrollment]
  );

  const handleVerifyTotp = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setError(null);

      const parsed = totpCodeSchema.safeParse({ code: totpCode });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Invalid code.");
        return;
      }

      setIsPending(true);
      try {
        const result = await authClient.twoFactor.verifyTotp({
          code: parsed.data.code,
        });
        setTotpCode("");

        if (result.error) {
          setError("Invalid verification code. Check your authenticator clock.");
          return;
        }

        setTotpUri("");
        setPhase("save_backup_codes");
      } catch {
        setTotpCode("");
        setError("Invalid verification code.");
      } finally {
        setIsPending(false);
      }
    },
    [totpCode]
  );

  const handleCopyBackupCodes = React.useCallback(async () => {
    try {
      await navigator.clipboard.writeText(backupCodes.join("\n"));
      setCopiedCodes(true);
      window.setTimeout(() => setCopiedCodes(false), 1800);
    } catch {
      setCopiedCodes(false);
    }
  }, [backupCodes]);

  const handleDownloadBackupCodes = React.useCallback(() => {
    const content = [
      "dbscope two-factor backup codes",
      "Each code can be used once. Store them securely.",
      "",
      ...backupCodes,
      "",
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "dbscope-backup-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  }, [backupCodes]);

  const handleFinish = React.useCallback(() => {
    setBackupCodes([]);
    router.replace(userRole === "super_admin" ? "/admin" : "/inspector");
    router.refresh();
  }, [router, userRole]);

  const manualSecret = React.useMemo(
    () => (totpUri ? extractTotpSecret(totpUri) : ""),
    [totpUri]
  );

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="font-mono text-xs text-muted-foreground">
          {phase === "change_password"
            ? "Step 1 of 2 — Update password"
            : "Step 2 of 2 — Two-factor enrollment"}
        </p>
        <h1 className="text-base font-semibold tracking-tight text-foreground">
          {phase === "change_password"
            ? "Change temporary password"
            : phase === "save_backup_codes"
              ? "Save your backup codes"
              : "Set up authenticator app"}
        </h1>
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

      {phase === "change_password" ? (
        <form onSubmit={handleChangePassword} className="space-y-3" noValidate>
          <input
            type="text"
            name="username"
            value={userEmail}
            autoComplete="username"
            readOnly
            hidden
          />

          <div className="space-y-1.5">
            <Label htmlFor="current-password">Current password</Label>
            <PasswordInput
              id="current-password"
              name="currentPassword"
              autoComplete="current-password"
              required
              disabled={isPending}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current or temporary password"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="new-password">New password</Label>
            <PasswordInput
              id="new-password"
              name="newPassword"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
              disabled={isPending}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 12 characters"
            />
            <p className="text-xs text-muted-foreground">
              12 to 128 characters. Must differ from your email and temporary
              password.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirm-password">Confirm new password</Label>
            <PasswordInput
              id="confirm-password"
              name="confirmPassword"
              autoComplete="new-password"
              required
              disabled={isPending}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
            />
          </div>

          <Button type="submit" disabled={isPending} className="w-full">
            {isPending ? "Updating..." : "Update password and continue"}
          </Button>
        </form>
      ) : null}

      {phase === "start_totp" ? (
        <form onSubmit={handleStartTotpSubmit} className="space-y-3" noValidate>
          <p className="text-sm text-muted-foreground">
            Confirm your account password to generate your TOTP enrollment key.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="enable-2fa-password">Password</Label>
            <PasswordInput
              id="enable-2fa-password"
              autoComplete="current-password"
              required
              disabled={isPending}
              value={enablePassword}
              onChange={(e) => setEnablePassword(e.target.value)}
              placeholder="Enter your password"
            />
          </div>
          <Button type="submit" disabled={isPending} className="w-full">
            {isPending ? "Generating..." : "Continue"}
          </Button>
        </form>
      ) : null}

      {phase === "verify_totp" ? (
        <form onSubmit={handleVerifyTotp} className="space-y-4" noValidate>
          <p className="text-sm text-muted-foreground">
            Scan this QR code with your authenticator app or enter the manual
            key, then confirm with a 6-digit code.
          </p>

          <div className="flex justify-center rounded-[6px] border border-border bg-white p-4">
            <QRCodeSVG value={totpUri} size={160} level="M" />
          </div>

          {manualSecret ? (
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Manual key</p>
              <p className="rounded-[4px] border border-border bg-muted/50 px-2.5 py-1.5 font-mono text-xs break-all text-foreground select-all">
                {manualSecret}
              </p>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="enroll-totp-code">Verification code</Label>
            <Input
              id="enroll-totp-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              disabled={isPending}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="000000"
              className="font-mono tracking-wider"
            />
          </div>

          <Button type="submit" disabled={isPending} className="w-full">
            {isPending ? "Confirming..." : "Confirm authenticator"}
          </Button>
        </form>
      ) : null}

      {phase === "save_backup_codes" ? (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            These single-use backup codes are shown once. Save them before
            continuing.
          </p>

          <div className="grid grid-cols-2 gap-2 rounded-[6px] border border-border bg-muted/40 p-3 font-mono text-xs text-foreground">
            {backupCodes.map((backupCode) => (
              <div key={backupCode} className="select-all">
                {backupCode}
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyBackupCodes}
              className="flex-1"
            >
              {copiedCodes ? (
                <>
                  <Check aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadBackupCodes}
              className="flex-1"
            >
              <Download aria-hidden="true" />
              <span>Download</span>
            </Button>
          </div>

          <label className="flex items-center gap-2 text-sm text-foreground">
            <Checkbox
              checked={savedConfirmed}
              onCheckedChange={(checked) =>
                setSavedConfirmed(checked === true)
              }
            />
            <span>I saved these backup codes in a secure place.</span>
          </label>

          <Button
            type="button"
            disabled={!savedConfirmed}
            onClick={handleFinish}
            className="w-full"
          >
            Continue to Inspector
          </Button>
        </div>
      ) : null}
    </div>
  );
}

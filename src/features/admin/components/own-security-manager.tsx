"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { DataTable, TypeBadge, type DataTableColumn } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import type { ActiveSessionRow } from "@/features/admin/types";
import { authClient } from "@/features/auth/client";
import { changePasswordSchema } from "@/features/auth/schemas";

export function OwnSecurityManager({
  userEmail,
  twoFactorEnabled,
  sessions,
}: {
  userEmail: string;
  twoFactorEnabled: boolean;
  sessions: ActiveSessionRow[];
}) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);

  const handlePasswordChange = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setError(null);
      setStatusMsg(null);

      const parsed = changePasswordSchema.safeParse({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Check password fields.");
        return;
      }

      setIsPending(true);
      try {
        const res = await authClient.changePassword({
          currentPassword: parsed.data.currentPassword,
          newPassword: parsed.data.newPassword,
          revokeOtherSessions: true,
        });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        if (res.error) {
          setError(res.error.message ?? "Unable to update password.");
          return;
        }
        setStatusMsg("Password updated and other sessions revoked.");
        router.refresh();
      } catch {
        setError("Unable to update password.");
      } finally {
        setIsPending(false);
      }
    },
    [confirmPassword, currentPassword, newPassword, router]
  );

  const handleRevokeSession = React.useCallback(
    async (sessionId: string) => {
      setError(null);
      setIsPending(true);
      try {
        const res = await fetch("/api/admin/security/revoke-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          cache: "no-store",
          body: JSON.stringify({ sessionId }),
        });
        if (!res.ok) {
          setError("Unable to revoke session.");
          return;
        }
        router.refresh();
      } finally {
        setIsPending(false);
      }
    },
    [router]
  );

  const sessionCols: DataTableColumn<ActiveSessionRow>[] = [
    {
      key: "id",
      header: "Session",
      render: (row) => (
        <div className="flex items-center gap-2 font-mono text-xs">
          <span>{row.id.slice(0, 10)}…</span>
          {row.isCurrent ? (
            <TypeBadge label="current" category="identifier" />
          ) : null}
        </div>
      ),
    },
    {
      key: "created",
      header: "Created",
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.createdAt.slice(0, 16).replace("T", " ")} UTC
        </span>
      ),
    },
    {
      key: "expires",
      header: "Expires",
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.expiresAt.slice(0, 16).replace("T", " ")} UTC
        </span>
      ),
    },
    {
      key: "actions",
      header: "Action",
      align: "right",
      render: (row) => (
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          disabled={isPending || row.isCurrent}
          title={row.isCurrent ? "Current session" : "Revoke session"}
          aria-label={`Revoke session ${row.id.slice(0, 10)}`}
          onClick={() => handleRevokeSession(row.id)}
        >
          <LogOut aria-hidden="true" />
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {error ? (
        <div
          role="alert"
          className="rounded-[4px] border border-danger/40 bg-surface px-3 py-2 text-xs text-danger"
        >
          {error}
        </div>
      ) : null}
      {statusMsg ? (
        <div
          role="status"
          className="rounded-[4px] border border-accent/40 bg-surface px-3 py-2 text-xs text-accent"
        >
          {statusMsg}
        </div>
      ) : null}

      <section className="rounded-[6px] border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">
          Two-factor authentication
        </h2>
        <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
          <TypeBadge
            label={twoFactorEnabled ? "TOTP ENROLLED" : "NOT ENROLLED"}
            category={twoFactorEnabled ? "identifier" : "binary"}
          />
          <span>
            Mandatory for all accounts. Store your single-use backup codes in a
            password manager.
          </span>
        </div>
      </section>

      <section className="rounded-[6px] border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">
          Change password
        </h2>
        <form
          onSubmit={handlePasswordChange}
          className="mt-3 max-w-sm space-y-3"
        >
          <input
            type="text"
            value={userEmail}
            autoComplete="username"
            readOnly
            hidden
          />
          <div className="space-y-1">
            <Label htmlFor="own-current-pwd">Current password</Label>
            <PasswordInput
              id="own-current-pwd"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="own-new-pwd">New password</Label>
            <PasswordInput
              id="own-new-pwd"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 12 characters"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="own-confirm-pwd">Confirm new password</Label>
            <PasswordInput
              id="own-confirm-pwd"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
            />
          </div>
          <Button type="submit" size="sm" disabled={isPending}>
            {isPending ? "Updating..." : "Update password"}
          </Button>
        </form>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">
          Active sessions ({sessions.length})
        </h2>
        <DataTable
          columns={sessionCols}
          rows={sessions}
          getRowKey={(s) => s.id}
          emptyTitle="No active sessions"
          emptyDescription="No active sessions found."
        />
      </section>
    </div>
  );
}

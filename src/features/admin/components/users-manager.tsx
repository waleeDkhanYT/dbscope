"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  Check,
  Copy,
  Gauge,
  KeyRound,
  LogOut,
  Pencil,
  ShieldOff,
  Trash2,
  UserCheck,
} from "lucide-react";
import { DataTable, TypeBadge, type DataTableColumn } from "@/components/layout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AdminUserRow } from "@/features/admin/types";

type DestructiveKind = "suspend" | "delete" | "reset_password" | "reset_2fa";

interface PendingConfirm {
  kind: DestructiveKind;
  user: AdminUserRow;
}

export function UsersManager({
  users,
  currentUserId,
  defaultQuota,
}: {
  users: AdminUserRow[];
  currentUserId: string;
  defaultQuota: number;
}) {
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);

  // Filter/search state
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "active" | "suspended"
  >("all");

  // Create user dialog
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newEmail, setNewEmail] = React.useState("");
  const [newQuota, setNewQuota] = React.useState(String(defaultQuota));

  // Edit user dialog (name + daily quota)
  const [editTarget, setEditTarget] = React.useState<AdminUserRow | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editQuota, setEditQuota] = React.useState("50");

  // One-time temporary password modal (cleared immediately on close)
  const [oneTimeSecret, setOneTimeSecret] = React.useState<{
    email: string;
    password: string;
  } | null>(null);
  const [copiedSecret, setCopiedSecret] = React.useState(false);

  // Destructive email confirmation modal
  const [pendingConfirm, setPendingConfirm] =
    React.useState<PendingConfirm | null>(null);
  const [confirmEmailInput, setConfirmEmailInput] = React.useState("");

  // Quota modal
  const [quotaTarget, setQuotaTarget] = React.useState<AdminUserRow | null>(
    null
  );
  const [quotaValue, setQuotaValue] = React.useState("50");

  const postAdmin = React.useCallback(async (url: string, body: unknown) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(
        typeof data.message === "string" ? data.message : "Action failed."
      );
    }
    return data;
  }, []);

  const handleCreateUser = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setError(null);
      setIsPending(true);
      try {
        const parsedQuota = Number.parseInt(newQuota, 10);
        const res = await postAdmin("/api/admin/users/create", {
          name: newName,
          email: newEmail,
          ...(Number.isInteger(parsedQuota) && parsedQuota >= 1
            ? { dailyIntrospectionLimit: parsedQuota }
            : {}),
        });
        const tempPassword =
          typeof res.temporaryPassword === "string"
            ? res.temporaryPassword
            : "";
        const createdEmail = newEmail.trim().toLowerCase();
        setCreateOpen(false);
        setNewName("");
        setNewEmail("");
        setNewQuota(String(defaultQuota));
        if (tempPassword) {
          setOneTimeSecret({ email: createdEmail, password: tempPassword });
        }
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to create user.");
      } finally {
        setIsPending(false);
      }
    },
    [defaultQuota, newEmail, newName, newQuota, postAdmin, router]
  );

  const handleSimpleAction = React.useCallback(
    async (
      action: "unsuspend" | "revoke_sessions",
      targetUserId: string
    ) => {
      setError(null);
      setIsPending(true);
      try {
        await postAdmin("/api/admin/users/action", { action, targetUserId });
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Action failed.");
      } finally {
        setIsPending(false);
      }
    },
    [postAdmin, router]
  );

  const handleConfirmDestructive = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!pendingConfirm) return;
      setError(null);
      setIsPending(true);
      try {
        const res = await postAdmin("/api/admin/users/action", {
          action: pendingConfirm.kind,
          targetUserId: pendingConfirm.user.id,
          confirmEmail: confirmEmailInput,
        });
        const targetEmail = pendingConfirm.user.email;
        setPendingConfirm(null);
        setConfirmEmailInput("");

        if (
          pendingConfirm.kind === "reset_password" &&
          typeof res.temporaryPassword === "string"
        ) {
          setOneTimeSecret({
            email: targetEmail,
            password: res.temporaryPassword,
          });
        }
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Action failed.");
      } finally {
        setIsPending(false);
      }
    },
    [confirmEmailInput, pendingConfirm, postAdmin, router]
  );

  const handleEditSubmit = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!editTarget) return;
      const limit = Number.parseInt(editQuota, 10);
      if (!editName.trim()) {
        setError("Name is required.");
        return;
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
        setError("Quota must be between 1 and 1000.");
        return;
      }
      setError(null);
      setIsPending(true);
      try {
        await postAdmin("/api/admin/users/action", {
          action: "update_user",
          targetUserId: editTarget.id,
          name: editName.trim(),
          dailyIntrospectionLimit: limit,
        });
        setEditTarget(null);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to update user.");
      } finally {
        setIsPending(false);
      }
    },
    [editName, editQuota, editTarget, postAdmin, router]
  );

  const handleQuotaSubmit = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!quotaTarget) return;
      const limit = Number.parseInt(quotaValue, 10);
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
        setError("Quota must be between 1 and 1000.");
        return;
      }
      setError(null);
      setIsPending(true);
      try {
        await postAdmin("/api/admin/users/action", {
          action: "set_quota",
          targetUserId: quotaTarget.id,
          dailyIntrospectionLimit: limit,
        });
        setQuotaTarget(null);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Action failed.");
      } finally {
        setIsPending(false);
      }
    },
    [postAdmin, quotaTarget, quotaValue, router]
  );

  const handleCopySecret = React.useCallback(async () => {
    if (!oneTimeSecret) return;
    try {
      await navigator.clipboard.writeText(oneTimeSecret.password);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 1500);
    } catch {
      setCopiedSecret(false);
    }
  }, [oneTimeSecret]);

  const columns: DataTableColumn<AdminUserRow>[] = [
    {
      key: "user",
      header: "User",
      render: (row) => (
        <div>
          <p className="text-sm font-medium text-foreground">{row.name}</p>
          <p className="font-mono text-xs text-muted-foreground">{row.email}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (row) => <TypeBadge label={row.role} category="other" />,
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <TypeBadge
          label={row.banned ? "suspended" : "active"}
          category={row.banned ? "binary" : "identifier"}
        />
      ),
    },
    {
      key: "twoFactor",
      header: "2FA",
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.twoFactorEnabled ? "enrolled" : "pending"}
        </span>
      ),
    },
    {
      key: "quota",
      header: "Daily quota",
      align: "right",
      render: (row) => (
        <span className="font-mono text-xs tabular-nums">
          {row.dailyIntrospectionLimit}
        </span>
      ),
    },
    {
      key: "lastLogin",
      header: "Last login",
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.lastLoginAt ? row.lastLoginAt.slice(0, 10) : "—"}
        </span>
      ),
    },
    {
      key: "created",
      header: "Created",
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.createdAt.slice(0, 10)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => {
        const isSelf = row.id === currentUserId;
        return (
          <div className="flex flex-wrap items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              disabled={isPending}
              title="Edit user"
              aria-label={`Edit ${row.email}`}
              onClick={() => {
                setEditTarget(row);
                setEditName(row.name);
                setEditQuota(String(row.dailyIntrospectionLimit));
              }}
            >
              <Pencil aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              disabled={isPending}
              title="Set daily quota"
              aria-label={`Set daily quota for ${row.email}`}
              onClick={() => {
                setQuotaTarget(row);
                setQuotaValue(String(row.dailyIntrospectionLimit));
              }}
            >
              <Gauge aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              disabled={isPending}
              title="Reset password"
              aria-label={`Reset password for ${row.email}`}
              onClick={() =>
                setPendingConfirm({ kind: "reset_password", user: row })
              }
            >
              <KeyRound aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              disabled={isPending}
              title="Reset 2FA"
              aria-label={`Reset 2FA for ${row.email}`}
              onClick={() =>
                setPendingConfirm({ kind: "reset_2fa", user: row })
              }
            >
              <ShieldOff aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              disabled={isPending}
              title="Revoke all sessions"
              aria-label={`Revoke all sessions for ${row.email}`}
              onClick={() => handleSimpleAction("revoke_sessions", row.id)}
            >
              <LogOut aria-hidden="true" />
            </Button>
            {row.banned ? (
              <Button
                type="button"
                variant="outline"
                size="icon-xs"
                disabled={isPending}
                title="Unsuspend user"
                aria-label={`Unsuspend ${row.email}`}
                onClick={() => handleSimpleAction("unsuspend", row.id)}
              >
                <UserCheck aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="icon-xs"
                disabled={isPending || isSelf}
                title={isSelf ? "Cannot suspend own account" : "Suspend user"}
                aria-label={`Suspend ${row.email}`}
                onClick={() =>
                  setPendingConfirm({ kind: "suspend", user: row })
                }
              >
                <Ban aria-hidden="true" />
              </Button>
            )}
            <Button
              type="button"
              variant="destructive"
              size="icon-xs"
              disabled={isPending || isSelf}
              title={isSelf ? "Cannot delete own account" : "Delete user"}
              aria-label={`Delete ${row.email}`}
              onClick={() => setPendingConfirm({ kind: "delete", user: row })}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
        );
      },
    },
  ];

  const filteredUsers = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter === "active" && u.banned) return false;
      if (statusFilter === "suspended" && !u.banned) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, statusFilter, users]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name or email..."
            aria-label="Search users"
            className="h-8 w-56 text-xs"
          />
          <select
            aria-label="Filter users by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | "active" | "suspended")
            }
            className="h-8 rounded-[4px] border border-border bg-surface px-2 text-xs text-foreground"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
          Create user
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[4px] border border-danger/40 bg-surface px-3 py-2 text-xs text-danger"
        >
          {error}
        </div>
      ) : null}

      <DataTable
        columns={columns}
        rows={filteredUsers}
        getRowKey={(u) => u.id}
        emptyTitle="No users"
        emptyDescription="No matching accounts found."
      />

      {/* Create user dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create user</DialogTitle>
            <DialogDescription>
              Generates a one-time temporary password (24 characters).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateUser} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="create-user-name">Name</Label>
              <Input
                id="create-user-name"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Jane Doe"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="create-user-email">Email</Label>
              <Input
                id="create-user-email"
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="jane@company.com"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="create-user-quota">Daily introspection quota</Label>
              <Input
                id="create-user-quota"
                type="number"
                min={1}
                max={1000}
                value={newQuota}
                onChange={(e) => setNewQuota(e.target.value)}
                placeholder="50"
              />
            </div>
            <Button type="submit" disabled={isPending} className="w-full">
              {isPending ? "Creating..." : "Create user"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* One-time temporary password dialog */}
      <Dialog
        open={oneTimeSecret !== null}
        onOpenChange={(open) => {
          if (!open) {
            setOneTimeSecret(null);
            setCopiedSecret(false);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Temporary password (shown once)</DialogTitle>
            <DialogDescription>
              Share this securely with {oneTimeSecret?.email}. It cannot be
              retrieved again once this dialog is closed.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-[4px] border border-border bg-muted/50 px-3 py-2 font-mono text-xs text-foreground">
              <span className="break-all select-all">
                {oneTimeSecret?.password}
              </span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={handleCopySecret}
              >
                {copiedSecret ? (
                  <>
                    <Check className="size-3" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-3" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </Button>
            </div>
            <Button
              type="button"
              className="w-full"
              onClick={() => {
                setOneTimeSecret(null);
                setCopiedSecret(false);
              }}
            >
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Destructive email confirmation dialog */}
      <Dialog
        open={pendingConfirm !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingConfirm(null);
            setConfirmEmailInput("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm {pendingConfirm?.kind.replace("_", " ")}</DialogTitle>
            <DialogDescription>
              Type{" "}
              <span className="font-mono font-semibold text-foreground">
                {pendingConfirm?.user.email}
              </span>{" "}
              to confirm this action.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmDestructive} className="space-y-3">
            <Input
              type="email"
              required
              autoComplete="off"
              value={confirmEmailInput}
              onChange={(e) => setConfirmEmailInput(e.target.value)}
              placeholder={pendingConfirm?.user.email}
            />
            <Button
              type="submit"
              variant="destructive"
              disabled={
                isPending ||
                confirmEmailInput.trim().toLowerCase() !==
                  pendingConfirm?.user.email.toLowerCase()
              }
              className="w-full"
            >
              {isPending ? "Applying..." : "Confirm action"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit user dialog */}
      <Dialog
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit user</DialogTitle>
            <DialogDescription>{editTarget?.email}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="edit-user-name">Name</Label>
              <Input
                id="edit-user-name"
                required
                maxLength={100}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Full name"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-user-quota">Daily introspection quota</Label>
              <Input
                id="edit-user-quota"
                type="number"
                min={1}
                max={1000}
                required
                value={editQuota}
                onChange={(e) => setEditQuota(e.target.value)}
                placeholder="50"
              />
            </div>
            <Button type="submit" disabled={isPending} className="w-full">
              {isPending ? "Saving..." : "Save changes"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Quota dialog */}
      <Dialog
        open={quotaTarget !== null}
        onOpenChange={(open) => {
          if (!open) setQuotaTarget(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Set daily quota</DialogTitle>
            <DialogDescription>{quotaTarget?.email}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleQuotaSubmit} className="space-y-3">
            <Input
              type="number"
              min={1}
              max={1000}
              required
              value={quotaValue}
              onChange={(e) => setQuotaValue(e.target.value)}
              placeholder="50"
            />
            <Button type="submit" disabled={isPending} className="w-full">
              {isPending ? "Saving..." : "Save quota"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

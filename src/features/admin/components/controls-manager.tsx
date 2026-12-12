"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { DataTable, TypeBadge, type DataTableColumn } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  AdminControlsState,
  BlockedHostEntry,
} from "@/features/admin/types";

export function ControlsManager({ state }: { state: AdminControlsState }) {
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);
  const [hostnameInput, setHostnameInput] = React.useState("");
  const [defaultQuotaInput, setDefaultQuotaInput] = React.useState(
    String(state.defaultDailyQuota)
  );

  const postControl = React.useCallback(
    async (body: unknown) => {
      setError(null);
      setIsPending(true);
      try {
        const res = await fetch("/api/admin/controls", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          cache: "no-store",
          body: JSON.stringify(body),
        });
        const data = (await res.json()) as Record<string, unknown>;
        if (!res.ok) {
          throw new Error(
            typeof data.message === "string" ? data.message : "Update failed."
          );
        }
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Update failed.");
      } finally {
        setIsPending(false);
      }
    },
    [router]
  );

  const blockedCols: DataTableColumn<BlockedHostEntry>[] = [
    {
      key: "hash",
      header: "Host hash prefix",
      render: (row) => (
        <span className="font-mono text-xs">{row.hostHashPrefix}…</span>
      ),
    },
    {
      key: "createdAt",
      header: "Added",
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.createdAt.slice(0, 10)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) => (
        <Button
          type="button"
          variant="destructive"
          size="icon-xs"
          disabled={isPending}
          title="Remove blocked host"
          aria-label={`Remove blocked host ${row.hostHashPrefix}`}
          onClick={() =>
            postControl({
              action: "remove_blocked_host",
              hostHash: row.hostHash,
            })
          }
        >
          <Trash2 aria-hidden="true" />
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

      {/* Global kill switch */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-[6px] border border-border bg-surface p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Global kill switch
            </h2>
            <TypeBadge
              label={state.killSwitchEnabled ? "ENABLED" : "OFF"}
              category={state.killSwitchEnabled ? "binary" : "identifier"}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Immediately blocks all PostgreSQL and MongoDB introspection requests
            at the route guard layer.
          </p>
        </div>
        <Button
          type="button"
          variant={state.killSwitchEnabled ? "outline" : "destructive"}
          size="sm"
          disabled={isPending}
          onClick={() =>
            postControl({
              action: "set_kill_switch",
              enabled: !state.killSwitchEnabled,
            })
          }
        >
          {state.killSwitchEnabled
            ? "Disable kill switch"
            : "Enable kill switch"}
        </Button>
      </section>

      {/* Default daily quota */}
      <section className="rounded-[6px] border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">
          Default daily quota
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Applied to newly created user accounts.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const limit = Number.parseInt(defaultQuotaInput, 10);
            if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
              setError("Quota must be between 1 and 1000.");
              return;
            }
            void postControl({ action: "set_default_quota", limit });
          }}
          className="mt-3 flex max-w-xs items-end gap-2"
        >
          <div className="flex-1 space-y-1">
            <Label htmlFor="default-quota-input">Introspections / day</Label>
            <Input
              id="default-quota-input"
              type="number"
              min={1}
              max={1000}
              value={defaultQuotaInput}
              onChange={(e) => setDefaultQuotaInput(e.target.value)}
              placeholder="50"
            />
          </div>
          <Button type="submit" size="sm" disabled={isPending}>
            Save
          </Button>
        </form>
      </section>

      {/* Host blocklist (hashed immediately) */}
      <section className="space-y-3 rounded-[6px] border border-border bg-surface p-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Host blocklist (HMAC-SHA256 hashed)
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Paste a bare hostname to block. It is hashed immediately on the
            server and never stored in plaintext.
          </p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const raw = hostnameInput.trim();
            setHostnameInput("");
            if (!raw) return;
            void postControl({ action: "add_blocked_host", hostname: raw });
          }}
          className="flex max-w-md items-center gap-2"
        >
          <Input
            type="text"
            autoComplete="off"
            value={hostnameInput}
            onChange={(e) => setHostnameInput(e.target.value)}
            placeholder="ep-example.us-east-2.aws.neon.tech"
            className="font-mono text-xs"
          />
          <Button type="submit" size="sm" disabled={isPending}>
            Block host
          </Button>
        </form>
        <DataTable
          columns={blockedCols}
          rows={state.blockedHosts}
          getRowKey={(r) => r.hostHash}
          emptyTitle="No blocked hosts"
          emptyDescription="No host hashes are currently blocklisted."
        />
      </section>

      {/* Read-only env allowlists */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-[6px] border border-border bg-surface p-4">
          <h2 className="text-xs font-semibold text-foreground">
            Allowed PostgreSQL host suffixes (env, read-only)
          </h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {state.allowedPgHostSuffixes.map((s) => (
              <TypeBadge key={s} label={s} category="other" />
            ))}
          </div>
          <p className="mt-2 font-mono text-xs text-muted-foreground">
            Ports: {state.allowedPgPorts.join(", ")}
          </p>
        </div>

        <div className="rounded-[6px] border border-border bg-surface p-4">
          <h2 className="text-xs font-semibold text-foreground">
            Allowed MongoDB host suffixes (env, read-only)
          </h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {state.allowedMongoHostSuffixes.map((s) => (
              <TypeBadge key={s} label={s} category="other" />
            ))}
          </div>
          <p className="mt-2 font-mono text-xs text-muted-foreground">
            Ports: {state.allowedMongoPorts.join(", ")}
          </p>
        </div>
      </section>
    </div>
  );
}

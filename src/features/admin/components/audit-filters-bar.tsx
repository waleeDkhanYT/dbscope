"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface AuditFiltersBarProps {
  initialQ: string;
  initialCategory: string;
  initialEngine: string;
  initialStatus: string;
  initialFrom: string;
  initialTo: string;
}

export function AuditFiltersBar({
  initialQ,
  initialCategory,
  initialEngine,
  initialStatus,
  initialFrom,
  initialTo,
}: AuditFiltersBarProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  const [q, setQ] = React.useState(initialQ);
  const [category, setCategory] = React.useState(initialCategory);
  const [engine, setEngine] = React.useState(initialEngine);
  const [status, setStatus] = React.useState(initialStatus);
  const [from, setFrom] = React.useState(initialFrom);
  const [to, setTo] = React.useState(initialTo);

  const pushFilters = React.useCallback(
    (next: {
      q: string;
      category: string;
      engine: string;
      status: string;
      from: string;
      to: string;
    }) => {
      const params = new URLSearchParams();
      if (next.q.trim()) params.set("q", next.q.trim());
      if (next.category) params.set("category", next.category);
      if (next.engine) params.set("engine", next.engine);
      if (next.status) params.set("status", next.status);
      if (next.from) params.set("from", next.from);
      if (next.to) params.set("to", next.to);
      const qs = params.toString();
      startTransition(() => {
        router.replace(qs ? `/admin/audit?${qs}` : "/admin/audit", {
          scroll: false,
        });
      });
    },
    [router]
  );

  // Debounce free-text search by 300ms.
  const isFirstRender = React.useRef(true);
  React.useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      pushFilters({ q, category, engine, status, from, to });
    }, 300);
    return () => window.clearTimeout(timer);
    // Only debounce when `q` changes; dropdowns & dates update immediately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const hasFilters = Boolean(
    q || category || engine || status || from || to
  );

  return (
    <div
      aria-label="Audit log filters"
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-xs xl:flex-row xl:items-end"
    >
      {/* Debounced search */}
      <div className="min-w-0 flex-1 space-y-1.5">
        <label
          htmlFor="audit-search-input"
          className="block text-xs font-medium text-muted-foreground"
        >
          Search activity
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="audit-search-input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search actor name, email, or action (e.g. inspector.postgres)..."
            className="h-9 pl-9 text-xs"
          />
        </div>
      </div>

      {/* Dropdown filters & date range */}
      <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
        <div className="space-y-1.5">
          <label
            htmlFor="audit-category-select"
            className="block text-xs font-medium text-muted-foreground"
          >
            Category
          </label>
          <select
            id="audit-category-select"
            value={category}
            onChange={(e) => {
              const nextCategory = e.target.value;
              setCategory(nextCategory);
              pushFilters({
                q,
                category: nextCategory,
                engine,
                status,
                from,
                to,
              });
            }}
            className="h-9 w-full cursor-pointer rounded-lg border border-input bg-surface px-3 text-xs text-foreground shadow-xs focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 focus-visible:outline-none sm:w-36"
          >
            <option value="">All categories</option>
            <option value="auth">Authentication</option>
            <option value="inspector">Introspection</option>
            <option value="admin">Administration</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="audit-engine-select"
            className="block text-xs font-medium text-muted-foreground"
          >
            Database
          </label>
          <select
            id="audit-engine-select"
            value={engine}
            onChange={(e) => {
              const nextEngine = e.target.value;
              setEngine(nextEngine);
              pushFilters({
                q,
                category,
                engine: nextEngine,
                status,
                from,
                to,
              });
            }}
            className="h-9 w-full cursor-pointer rounded-lg border border-input bg-surface px-3 text-xs text-foreground shadow-xs focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 focus-visible:outline-none sm:w-36"
          >
            <option value="">All databases</option>
            <option value="postgres">PostgreSQL</option>
            <option value="mongo">MongoDB</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="audit-status-select"
            className="block text-xs font-medium text-muted-foreground"
          >
            Outcome
          </label>
          <select
            id="audit-status-select"
            value={status}
            onChange={(e) => {
              const nextStatus = e.target.value;
              setStatus(nextStatus);
              pushFilters({
                q,
                category,
                engine,
                status: nextStatus,
                from,
                to,
              });
            }}
            className="h-9 w-full cursor-pointer rounded-lg border border-input bg-surface px-3 text-xs text-foreground shadow-xs focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 focus-visible:outline-none sm:w-36"
          >
            <option value="">All outcomes</option>
            <option value="success">Success</option>
            <option value="failed">Failed / Blocked</option>
          </select>
        </div>

        {/* Date filters */}
        <div className="space-y-1.5">
          <label
            htmlFor="audit-from-date"
            className="block text-xs font-medium text-muted-foreground"
          >
            From date
          </label>
          <input
            id="audit-from-date"
            type="date"
            value={from}
            placeholder="YYYY-MM-DD"
            onChange={(e) => {
              const nextFrom = e.target.value;
              setFrom(nextFrom);
              pushFilters({ q, category, engine, status, from: nextFrom, to });
            }}
            className="h-9 w-full rounded-lg border border-input bg-surface px-3 font-mono text-xs text-foreground shadow-xs focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 focus-visible:outline-none sm:w-36"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="audit-to-date"
            className="block text-xs font-medium text-muted-foreground"
          >
            To date
          </label>
          <input
            id="audit-to-date"
            type="date"
            value={to}
            placeholder="YYYY-MM-DD"
            onChange={(e) => {
              const nextTo = e.target.value;
              setTo(nextTo);
              pushFilters({ q, category, engine, status, from, to: nextTo });
            }}
            className="h-9 w-full rounded-lg border border-input bg-surface px-3 font-mono text-xs text-foreground shadow-xs focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 focus-visible:outline-none sm:w-36"
          />
        </div>

        <Button
          type="button"
          variant="outline"
          size="default"
          disabled={isPending}
          onClick={() => startTransition(() => router.refresh())}
          title="Refresh audit table"
        >
          <RefreshCw
            className={cn("size-3.5", isPending && "animate-spin")}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </Button>

        {hasFilters ? (
          <Button
            type="button"
            variant="outline"
            size="default"
            disabled={isPending}
            onClick={() => {
              setQ("");
              setCategory("");
              setEngine("");
              setStatus("");
              setFrom("");
              setTo("");
              pushFilters({
                q: "",
                category: "",
                engine: "",
                status: "",
                from: "",
                to: "",
              });
            }}
          >
            <X className="size-3.5" aria-hidden="true" />
            <span>Clear</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

import * as React from "react";
import { cn } from "@/lib/utils";

export type DatabaseEngine = "postgres" | "mongo";

export interface EngineBadgeProps {
  engine: DatabaseEngine;
  className?: string;
}

export function EngineBadge({ engine, className }: EngineBadgeProps) {
  const isPg = engine === "postgres";
  const label = isPg ? "PG" : "MDB";
  const accessibleName = isPg ? "PostgreSQL" : "MongoDB";

  return (
    <span
      aria-label={accessibleName}
      title={accessibleName}
      className={cn(
        "inline-flex h-6 items-center rounded-md border px-2 font-mono text-xs font-semibold tracking-wide",
        isPg
          ? "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300"
          : "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        className
      )}
    >
      {label}
    </span>
  );
}

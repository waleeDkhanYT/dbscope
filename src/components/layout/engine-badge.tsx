import * as React from "react";
import { cn } from "@/lib/utils";

export type DatabaseEngine = "postgres" | "mongo";

export interface EngineBadgeProps {
  engine: DatabaseEngine;
  className?: string;
}

export function EngineBadge({ engine, className }: EngineBadgeProps) {
  const label = engine === "postgres" ? "PG" : "MDB";
  const accessibleName = engine === "postgres" ? "PostgreSQL" : "MongoDB";

  return (
    <span
      aria-label={accessibleName}
      title={accessibleName}
      className={cn(
        "inline-flex h-5 items-center rounded-[4px] border border-border bg-muted/60 px-1.5 font-mono text-[11px] font-semibold tracking-wide text-foreground",
        className
      )}
    >
      {label}
    </span>
  );
}

import * as React from "react";
import Link from "next/link";
import { MobileSidebarTrigger } from "@/components/layout/mobile-sidebar-trigger";
import {
  ThemeToggle,
  type ThemePreference,
} from "@/components/layout/theme-toggle";
import { cn } from "@/lib/utils";

export interface AppShellProps {
  children: React.ReactNode;
  sidebar?: React.ReactNode;
  userMenu?: React.ReactNode;
  initialTheme?: ThemePreference;
  className?: string;
}

export function AppShell({
  children,
  sidebar,
  userMenu,
  initialTheme = "system",
  className,
}: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border bg-surface px-4">
        <div className="flex items-center gap-2.5">
          {sidebar ? <MobileSidebarTrigger sidebar={sidebar} /> : null}
          <Link
            href="/"
            className="font-mono text-sm font-semibold tracking-tight text-foreground focus-visible:rounded-[4px] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            dbscope
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle initialTheme={initialTheme} />
          {userMenu}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {sidebar ? (
          <aside
            aria-label="Sidebar"
            className="hidden w-64 shrink-0 border-r border-border bg-surface md:block"
          >
            {sidebar}
          </aside>
        ) : null}
        <main className={cn("min-w-0 flex-1 p-4 md:p-6", className)}>
          {children}
        </main>
      </div>
    </div>
  );
}

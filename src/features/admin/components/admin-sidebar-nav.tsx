"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ADMIN_NAV_ITEMS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/usage", label: "Usage" },
  { href: "/admin/audit", label: "Audit log" },
  { href: "/admin/controls", label: "Controls" },
  { href: "/admin/security", label: "Own security" },
] as const;

export function AdminSidebarNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Admin navigation" className="flex h-full flex-col p-3">
      <p className="px-2 pb-2 font-mono text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Administration
      </p>
      <div className="space-y-0.5">
        {ADMIN_NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "block rounded-[4px] px-2.5 py-1.5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                isActive
                  ? "bg-accent/15 font-medium text-accent"
                  : "text-foreground hover:bg-muted"
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </div>

      <div className="mt-auto border-t border-border pt-3">
        <Link
          href="/inspector"
          className="block rounded-[4px] px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          Open Inspector →
        </Link>
      </div>
    </nav>
  );
}

"use client";

import * as React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export type ThemePreference = "light" | "dark" | "system";

const THEME_COOKIE_NAME = "dbscope_theme";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

function writeThemeCookie(theme: ThemePreference): void {
  const secureFlag =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "; Secure"
      : "";
  if (theme === "system") {
    document.cookie = `${THEME_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax${secureFlag}`;
    return;
  }
  document.cookie = `${THEME_COOKIE_NAME}=${theme}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax${secureFlag}`;
}

function applyThemeClass(theme: ThemePreference): void {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  if (theme === "light") {
    root.classList.add("light");
  } else if (theme === "dark") {
    root.classList.add("dark");
  }
}

export function ThemeToggle({
  initialTheme = "system",
}: {
  initialTheme?: ThemePreference;
}) {
  const [theme, setTheme] = React.useState<ThemePreference>(initialTheme);

  const cycleTheme = React.useCallback(() => {
    const nextTheme: ThemePreference =
      theme === "system" ? "light" : theme === "light" ? "dark" : "system";
    setTheme(nextTheme);
    applyThemeClass(nextTheme);
    writeThemeCookie(nextTheme);
  }, [theme]);

  const label =
    theme === "light"
      ? "Theme: Light (switch to Dark)"
      : theme === "dark"
        ? "Theme: Dark (switch to System)"
        : "Theme: System (switch to Light)";

  return (
    <Button
      type="button"
      variant="outline"
      size="icon-sm"
      onClick={cycleTheme}
      aria-label={label}
      title={label}
    >
      {theme === "light" ? (
        <Sun aria-hidden="true" />
      ) : theme === "dark" ? (
        <Moon aria-hidden="true" />
      ) : (
        <Monitor aria-hidden="true" />
      )}
    </Button>
  );
}

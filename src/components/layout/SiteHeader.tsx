"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";
import ArrowLeft from "lucide-react/dist/esm/icons/arrow-left.mjs";
import { GitHubMark } from "@/components/GitHubMark";
import { useTheme } from "@/components/ThemeProvider";
import { DEFAULT_THEME } from "@/lib/theme-constants";
import { cn } from "@/lib/utils";

const RESERVED_TOP_LEVEL = new Set(["about", "compare"]);

function isProfileDashboardPath(pathname: string): boolean {
  const segment = pathname.split("/").filter(Boolean)[0];
  return Boolean(segment) && !RESERVED_TOP_LEVEL.has(segment);
}

export function SiteHeader() {
  const pathname = usePathname();
  const showBack = pathname !== "/";
  const isProfile = isProfileDashboardPath(pathname);
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const current =
    mounted && (theme === "light" || theme === "dark") ? theme : DEFAULT_THEME;
  const upcoming = current === "light" ? "dark" : "light";

  const toggleTheme = useCallback(() => {
    setTheme(upcoming);
  }, [setTheme, upcoming]);

  return (
    <header
      className={cn(
        "no-print apple-glass sticky top-0 z-50 flex w-full shrink-0 items-center justify-between px-3 py-1 sm:px-5",
      )}
    >
      <div className="flex items-center gap-1">
        {showBack ? (
          <Link
            href="/"
            data-testid="dashboard-back"
            className={cn(
              "inline-flex shrink-0 items-center justify-center rounded-full p-1.5 text-gh-gray-5",
              "transition-colors duration-300 hover:bg-[var(--color-canvas-subtle-active)] hover:text-gh-gray-7",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gh-blue",
              "tap-target-mobile",
            )}
            aria-label="Back to home"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </Link>
        ) : null}

        <button
          type="button"
          onClick={toggleTheme}
          disabled={!mounted}
          data-testid="site-logo"
          className={cn(
            "relative inline-flex items-center justify-center rounded-full p-1.5",
            "transition-opacity duration-300 hover:opacity-85",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gh-blue",
            "tap-target-mobile",
          )}
          aria-label={
            mounted
              ? `GitInsight. Theme: ${current}. Switch to ${upcoming}`
              : "GitInsight"
          }
          title={
            mounted ? `${current} (switch to ${upcoming})` : "GitInsight"
          }
        >
          <GitHubMark className="h-7 w-7 text-fg-default" />
        </button>
      </div>

      {!isProfile ? (
        <nav aria-label="Primary links" className="flex items-center gap-1 text-sm font-medium">
          <Link
            href="/compare"
            className={cn(
              "rounded-full px-3 py-1 transition-colors duration-300",
              pathname === "/compare"
                ? "bg-[var(--color-canvas-subtle-active)] text-gh-gray-7"
                : "text-gh-gray-5 hover:bg-[var(--color-canvas-subtle-active)] hover:text-gh-gray-7",
            )}
          >
            Compare
          </Link>
          <Link
            href="/about"
            className={cn(
              "rounded-full px-3 py-1 transition-colors duration-300",
              pathname === "/about"
                ? "bg-[var(--color-canvas-subtle-active)] text-gh-gray-7"
                : "text-gh-gray-5 hover:bg-[var(--color-canvas-subtle-active)] hover:text-gh-gray-7",
            )}
          >
            About
          </Link>
        </nav>
      ) : (
        <nav aria-label="Primary links" className="flex items-center gap-1 text-xs font-medium">
          <Link
            href="/compare"
            className="rounded-full px-2.5 py-1 text-gh-gray-5 transition-colors duration-300 hover:bg-[var(--color-canvas-subtle-active)] hover:text-gh-gray-7"
          >
            Compare
          </Link>
          <Link
            href="/about"
            className="rounded-full px-2.5 py-1 text-gh-gray-5 transition-colors duration-300 hover:bg-[var(--color-canvas-subtle-active)] hover:text-gh-gray-7"
          >
            About
          </Link>
        </nav>
      )}
    </header>
  );
}

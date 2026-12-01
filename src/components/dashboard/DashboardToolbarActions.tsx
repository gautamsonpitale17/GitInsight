"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import Download from "lucide-react/dist/esm/icons/download.mjs";
import GitCompareArrows from "lucide-react/dist/esm/icons/git-compare-arrows.mjs";
import HelpCircle from "lucide-react/dist/esm/icons/help-circle.mjs";
import Loader2 from "lucide-react/dist/esm/icons/loader-2.mjs";
import Moon from "lucide-react/dist/esm/icons/moon.mjs";
import RefreshCw from "lucide-react/dist/esm/icons/refresh-cw.mjs";
import Sun from "lucide-react/dist/esm/icons/sun.mjs";
import { useTheme } from "@/components/ThemeProvider";
import { useToast } from "@/components/ui/Toast";
import { exportDashboardData, refreshDashboardData } from "@/lib/dashboard-actions";
import { ghBtnSecondary } from "@/lib/interactive-classes";
import { DEFAULT_THEME } from "@/lib/theme-constants";
import { cn } from "@/lib/utils";

type DashboardToolbarActionsProps = {
  username: string;
};

export const OPEN_SHORTCUTS_EVENT = "gitinsight:open-shortcuts";

export function DashboardToolbarActions({ username }: DashboardToolbarActionsProps) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { success: showSuccess, error: showError } = useToast();
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);

  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const currentTheme =
    mounted && (theme === "light" || theme === "dark") ? theme : DEFAULT_THEME;
  const nextTheme = currentTheme === "light" ? "dark" : "light";

  async function handleRefresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const result = await refreshDashboardData(username);
      if (!result.ok) {
        showError(result.error);
        return;
      }
      showSuccess("Data refreshed");
      router.refresh();
    } catch {
      showError("Could not refresh data");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      const result = await exportDashboardData(username);
      if (!result.ok) {
        showError(result.error);
        return;
      }
      showSuccess("Export downloaded");
    } catch {
      showError("Export failed");
    } finally {
      setExporting(false);
    }
  }

  function handleOpenShortcuts() {
    window.dispatchEvent(new CustomEvent(OPEN_SHORTCUTS_EVENT));
  }

  const iconBtnClass = cn(
    ghBtnSecondary,
    "tap-target-mobile h-9 gap-1.5 px-2.5 text-xs text-gh-gray-6",
  );

  return (
    <div className="no-print flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Dashboard actions">
      <Link
        href={`/compare?u1=${encodeURIComponent(username)}`}
        className={iconBtnClass}
        title="Compare with another developer"
      >
        <GitCompareArrows className="h-3.5 w-3.5" aria-hidden />
        <span className="hidden sm:inline">Compare</span>
      </Link>

      <button
        type="button"
        onClick={handleRefresh}
        disabled={refreshing}
        className={iconBtnClass}
        aria-label="Refresh dashboard data"
        title="Refresh data (r)"
      >
        {refreshing ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : (
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
        )}
        <span className="hidden lg:inline">Refresh</span>
      </button>

      <button
        type="button"
        onClick={handleExport}
        disabled={exporting}
        className={iconBtnClass}
        aria-label="Export dashboard JSON"
        title="Export JSON (e)"
      >
        {exporting ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : (
          <Download className="h-3.5 w-3.5" aria-hidden />
        )}
        <span className="hidden lg:inline">Export</span>
      </button>

      <button
        type="button"
        onClick={() => setTheme(nextTheme)}
        disabled={!mounted}
        className={cn(iconBtnClass, "w-9 px-0")}
        aria-label={mounted ? `Switch to ${nextTheme} mode` : "Toggle theme"}
        title="Toggle theme (d)"
      >
        {currentTheme === "dark" ? (
          <Sun className="h-3.5 w-3.5" aria-hidden />
        ) : (
          <Moon className="h-3.5 w-3.5" aria-hidden />
        )}
      </button>

      <button
        type="button"
        onClick={handleOpenShortcuts}
        className={cn(iconBtnClass, "w-9 px-0")}
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts (?)"
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}

"use client";

import { useEffect } from "react";
import { DashboardKeyboardShortcutsLayer } from "@/components/dashboard/DashboardLayout";
import { DashboardToolbarActions } from "@/components/dashboard/DashboardToolbarActions";
import { DashboardUserSearch } from "@/components/dashboard/DashboardUserSearch";
import { ServerDashboardHeader } from "@/components/dashboard/ServerDashboardHeader";
import { saveRecentSearch } from "@/lib/recent-searches";

type DashboardCaptureShellProps = {
  username: string;
  children: React.ReactNode;
};

export function DashboardCaptureShell({
  username,
  children,
}: DashboardCaptureShellProps) {
  const login = username.trim();

  useEffect(() => {
    if (login) {
      saveRecentSearch(login);
    }
  }, [login]);

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-6 lg:gap-8">
      <DashboardKeyboardShortcutsLayer username={login} />
      <div className="dashboard-toolbar no-print">
        <ServerDashboardHeader username={login} />
        <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2 md:w-auto md:justify-end">
          <DashboardUserSearch currentUsername={login} className="w-full sm:w-56 md:w-64" />
          <DashboardToolbarActions username={login} />
        </div>
      </div>

      <div
        id="dashboard-capture-root"
        className="dashboard-capture-root flex min-w-0 flex-col gap-4 sm:gap-6 lg:gap-8"
      >
        {children}
      </div>
    </div>
  );
}

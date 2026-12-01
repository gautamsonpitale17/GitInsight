"use client";

import { useCallback, useSyncExternalStore } from "react";

export const SIDEBAR_DETAILS_SESSION_KEY = "gitinsight:dashboard-sidebar-details";

const sidebarListeners = new Set<() => void>();

function notifySidebarListeners() {
  for (const listener of sidebarListeners) {
    listener();
  }
}

function readStoredOpen(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    return sessionStorage.getItem(SIDEBAR_DETAILS_SESSION_KEY) === "true";
  } catch {
    return false;
  }
}

function writeStoredOpen(open: boolean): void {
  try {
    sessionStorage.setItem(SIDEBAR_DETAILS_SESSION_KEY, open ? "true" : "false");
  } catch {
    // sessionStorage unavailable
  }
  notifySidebarListeners();
}

function subscribeSidebar(onChange: () => void) {
  sidebarListeners.add(onChange);
  return () => {
    sidebarListeners.delete(onChange);
  };
}

const subscribeEmpty = () => () => {};

/**
 * Persists mobile profile "Details" panel open state in sessionStorage for the tab session.
 */
export function useSidebarToggle() {
  const open = useSyncExternalStore(subscribeSidebar, readStoredOpen, () => false);
  const hydrated = useSyncExternalStore(
    subscribeEmpty,
    () => true,
    () => false,
  );

  const toggle = useCallback(() => {
    writeStoredOpen(!readStoredOpen());
  }, []);

  const setOpenPersisted = useCallback((next: boolean) => {
    writeStoredOpen(next);
  }, []);

  return {
    open,
    toggle,
    setOpen: setOpenPersisted,
    hydrated,
  };
}

"use client";

import { useEffect, useRef } from "react";
import { useToast } from "@/components/ui/Toast";

type RateLimitToastEffectProps = {
  username: string;
  isStale?: boolean;
  isRateLimited?: boolean;
};

function sessionKey(username: string): string {
  return `gitinsight-rate-limit-toast:${username.toLowerCase()}`;
}

/** Shows a toast once per session when GitHub API rate limits and cached data is displayed. */
export function RateLimitToastEffect({
  username,
  isStale = false,
  isRateLimited = false,
}: RateLimitToastEffectProps) {
  const { info } = useToast();
  const shownRef = useRef(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      return;
    }

    if (!isStale && !isRateLimited) {
      return;
    }

    const login = username.trim();
    if (!login || shownRef.current) {
      return;
    }

    const storageKey = sessionKey(login);
    if (typeof sessionStorage !== "undefined" && sessionStorage.getItem(storageKey)) {
      shownRef.current = true;
      return;
    }

    shownRef.current = true;
    try {
      sessionStorage.setItem(storageKey, "1");
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
    info("Rate limit reached. Showing cached data.");
  }, [info, isRateLimited, isStale, username]);

  return null;
}

import "server-only";

import { after } from "next/server";
import {
  getCachedUserContributions,
  getCachedUserEvents,
  getCachedUserLanguages,
  getCachedUserNetwork,
  getCachedUserRepos,
  getCachedUserStars,
  getCachedUserStreaks,
} from "@/lib/github-services";
import { isRateLimitEnforced } from "@/lib/rate-limit-env";

async function warmGithubApiCacheAsync(username: string): Promise<void> {
  await Promise.allSettled([
    getCachedUserRepos(username),
    getCachedUserLanguages(username),
    getCachedUserEvents(username),
    getCachedUserContributions(username),
    getCachedUserStreaks(username),
    getCachedUserNetwork(username),
    getCachedUserStars(username),
  ]);
}

/**
 * Fire-and-forget direct warming to populate Redis for all dashboard sections
 * without loopback HTTP calls. Uses Next.js `after()` when available.
 */
export function warmGithubApiCache(username: string): void {
  if (!isRateLimitEnforced()) {
    return;
  }

  const run = () => warmGithubApiCacheAsync(username).catch(() => undefined);

  try {
    after(run);
  } catch {
    void run();
  }
}

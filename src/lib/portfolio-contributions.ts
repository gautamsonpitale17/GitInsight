import "server-only";

import { cacheWithSWR, CacheKeys } from "@/lib/cache";
import { fetchUserContributions, type ContributionsPayload } from "@/lib/contributions";
import { GITHUB_API_TIMEOUT_MS, withTimeout } from "@/lib/timeout";

/** Server-side contribution calendar for the portfolio heatmap (SSR + hydration). */
export async function loadPortfolioContributions(
  username: string,
): Promise<ContributionsPayload | null> {
  try {
    const { data } = await cacheWithSWR(
      CacheKeys.contributions(username),
      () => withTimeout(fetchUserContributions(username), GITHUB_API_TIMEOUT_MS),
      300,
      3600,
    );

    return data;
  } catch {
    return null;
  }
}

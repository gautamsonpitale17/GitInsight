import "server-only";

import { cache } from "react";
import {
  fetchDashboardActivity,
  fetchDashboardLanguages,
  fetchDashboardNetwork,
  fetchDashboardProfile,
  fetchDashboardRepos,
  fetchDashboardStarred,
  fetchDashboardStreaks,
} from "@/lib/analytics";

/** Request-scoped deduplication for parallel section streams. */
export const getDashboardProfile = cache(fetchDashboardProfile);
export const getDashboardActivity = cache(fetchDashboardActivity);
export const getDashboardLanguages = cache(fetchDashboardLanguages);
export const getDashboardRepos = cache(async (username: string) => {
  const result = await fetchDashboardRepos(username);
  return { ...result, fetchedAt: Date.now() };
});
export const getDashboardStreaks = cache(fetchDashboardStreaks);
export const getDashboardNetwork = cache(fetchDashboardNetwork);
export const getDashboardStarred = cache(fetchDashboardStarred);

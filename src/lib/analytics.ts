import "server-only";

import { cache } from "react";
import { groupActivitiesByDate } from "@/lib/activity-grouping";
import { computeLanguageBreakdown } from "@/lib/analytics-client";
import {
  buildCommitFrequency,
  calculateStreaks,
  calculateStreaksFromActiveDays,
  formatActivityItem,
  rankRepos,
} from "@/lib/analytics-metrics";
import { computeConsistencyScore } from "@/lib/consistency-score";
import { DASHBOARD_FRESH_MAX_AGE_SECONDS } from "@/lib/constants";
import {
  GITHUB_API_TIMEOUT_MESSAGE,
  RATE_LIMIT_MESSAGE,
  USER_NOT_FOUND_MESSAGE,
} from "@/lib/dashboard-errors";
import {
  CacheKeys,
  type CacheStatus,
  type DashboardCacheSection,
  dedupeInFlightRequest,
  getDashboardCacheBatch,
  getRateLimitState,
  scheduleBackgroundRevalidation,
} from "@/lib/cache";
import type { ContributionsPayload } from "@/lib/contributions";
import {
  type EventsCachePayload,
  fetchUserContributionsUncached,
  fetchUserEventsUncached,
  fetchUserProfileUncached,
  getCachedUserContributions,
  getCachedUserEvents,
  getCachedUserLanguages,
  getCachedUserNetwork,
  getCachedUserProfile,
  getCachedUserRepos,
  getCachedUserStars,
  getCachedUserStreaks,
  type LanguagesApiResponse,
  type NetworkApiResponse,
  RateLimitExceededError,
  type ReposApiResponse,
  type ServiceResult,
  type StarsApiResponse,
  type StreaksApiResponse,
} from "@/lib/github-services";
import { UserNotFoundError } from "@/lib/github-route";
import { GITHUB_API_TIMEOUT_MS, isTimeoutError, withTimeout } from "@/lib/timeout";
import type {
  ActivitySection,
  DashboardCacheMeta,
  DashboardData,
  DashboardSection,
  DashboardSectionError,
  GitHubEvent,
  HeatmapCell,
  HeatmapLevel,
  LanguageBreakdown,
  NetworkStats,
  ReposSection,
  StarredSection,
  StreakData,
  UserProfile,
  WeeklyCommit,
} from "@/types/github";

export type { HeatmapCell, HeatmapLevel };
export type {
  CompletenessResult,
  SocialScoreBadge,
} from "@/lib/analytics-types";
export type {
  CollabStyle,
  CollabStyleMetrics,
  CollabStyleType,
  DiversityReport,
  PeakActivityPeriod,
  PeakPeriod,
  UserMetricsPercentiles,
} from "@/lib/analytics-metrics";
export {
  buildCommitFrequency,
  calculateStreaks,
  calculateStreaksFromActiveDays,
  computePercentile,
  detectCollaborationStyle,
  detectPeakActivityPeriod,
  formatActivityItem,
  profileCompletenessScore,
  rankRepos,
  rankUserMetrics,
  repoDiversityScore,
  scoreRepo,
} from "@/lib/analytics-metrics";
export type {
  ConsistencyGrade,
  ConsistencyScoreResult,
} from "@/lib/consistency-score";
export { computeConsistencyScore, getConsistencyGrade } from "@/lib/consistency-score";

const DASHBOARD_ACTIVITY_EVENT_TYPES = new Set([
  "PushEvent",
  "PullRequestEvent",
  "IssuesEvent",
  "CreateEvent",
  "WatchEvent",
  "ForkEvent",
]);

interface FetchSectionResult<T> {
  section: DashboardSection;
  data: T | null;
  error: string | null;
  resetAt?: string | null;
  cacheStatus?: CacheStatus;
}

const getDashboardCacheBatchCached = cache(getDashboardCacheBatch);
const getRateLimitStateCached = cache(getRateLimitState);

function isGithubRateLimitErrorMessage(message: string | null | undefined): boolean {
  if (!message) {
    return false;
  }

  return (
    message === RATE_LIMIT_MESSAGE ||
    message.startsWith(`${RATE_LIMIT_MESSAGE}::`) ||
    /rate limit exceeded/i.test(message)
  );
}

function mapSectionError(error: unknown): { message: string; resetAt?: string | null } {
  if (error instanceof UserNotFoundError) {
    return { message: USER_NOT_FOUND_MESSAGE };
  }
  if (error instanceof RateLimitExceededError) {
    return { message: RATE_LIMIT_MESSAGE, resetAt: error.resetAt };
  }
  if (isTimeoutError(error)) {
    return { message: GITHUB_API_TIMEOUT_MESSAGE };
  }
  const message = error instanceof Error ? error.message : "Unknown error";
  if (/rate limit exceeded/i.test(message)) {
    const resetAt =
      error instanceof Error && "resetAt" in error && typeof error.resetAt === "string"
        ? error.resetAt
        : null;
    return { message: RATE_LIMIT_MESSAGE, resetAt };
  }
  return { message };
}

function triggerStaleRefresh(section: DashboardCacheSection, username: string): void {
  switch (section) {
    case "profile":
      scheduleBackgroundRevalidation(
        CacheKeys.user(username),
        () => withTimeout(fetchUserProfileUncached(username), GITHUB_API_TIMEOUT_MS),
        300,
        3000,
      );
      break;
    case "activity":
      scheduleBackgroundRevalidation(
        CacheKeys.events(username),
        () => withTimeout(fetchUserEventsUncached(username), GITHUB_API_TIMEOUT_MS),
        180,
        1800,
      );
      break;
    case "contributions":
      scheduleBackgroundRevalidation(
        CacheKeys.contributions(username),
        () => withTimeout(fetchUserContributionsUncached(username), GITHUB_API_TIMEOUT_MS),
        300,
        3600,
      );
      break;
    default:
      break;
  }
}

async function callDirectService<T>(
  section: DashboardSection,
  username: string,
): Promise<ServiceResult<T>> {
  switch (section) {
    case "profile":
      return (await getCachedUserProfile(username)) as ServiceResult<T>;
    case "repos":
      return (await getCachedUserRepos(username)) as ServiceResult<T>;
    case "languages":
      return (await getCachedUserLanguages(username)) as ServiceResult<T>;
    case "activity":
      return (await getCachedUserEvents(username)) as ServiceResult<T>;
    case "contributions":
      return (await getCachedUserContributions(username, {
        onUserNotFound: () => {
          throw new UserNotFoundError();
        },
      })) as ServiceResult<T>;
    case "streaks":
      return (await getCachedUserStreaks(username)) as ServiceResult<T>;
    case "network":
      return (await getCachedUserNetwork(username)) as ServiceResult<T>;
    case "starred":
      return (await getCachedUserStars(username)) as ServiceResult<T>;
  }
}

async function resolveGithubSection<T>(
  section: DashboardSection,
  username: string,
): Promise<FetchSectionResult<T>> {
  const trimmedUsername = username.trim();
  const cached = (await getDashboardCacheBatchCached(trimmedUsername))[section];

  if (cached?.data != null) {
    if (cached.status === "STALE") {
      triggerStaleRefresh(section, trimmedUsername);
    }
    return {
      section,
      data: cached.data as T,
      error: null,
      cacheStatus: cached.status,
    };
  }

  const rateLimit = await getRateLimitStateCached();
  if (rateLimit && rateLimit.remaining <= 0) {
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (nowSeconds < rateLimit.resetAt) {
      return {
        section,
        data: null,
        error: RATE_LIMIT_MESSAGE,
        resetAt: new Date(rateLimit.resetAt * 1000).toISOString(),
      };
    }
  }

  try {
    const result = await dedupeInFlightRequest(
      `gi:section:${trimmedUsername}:${section}`,
      () => callDirectService<T>(section, trimmedUsername),
    );
    return {
      section,
      data: result.data,
      error: null,
      cacheStatus: result.status,
    };
  } catch (error) {
    const mapped = mapSectionError(error);
    return {
      section,
      data: null,
      error: mapped.message,
      resetAt: mapped.resetAt ?? null,
    };
  }
}

const fetchGithubSection = cache(resolveGithubSection);

function mapStreaksApiResponse(data: StreaksApiResponse): StreakData {
  return {
    current: data.current_streak,
    longest: data.longest_streak,
    totalActiveDays: data.total_active_days,
    lastActive: data.last_active_date ?? "",
    timeline: data.timeline?.map((point) => ({
      date: point.date,
      active: point.active,
      streakLength: point.streak_length,
      inCurrentStreak: point.in_current_streak,
    })),
  };
}

function mapNetworkApiResponse(data: NetworkApiResponse): NetworkStats {
  return {
    followersCount: data.followers_count,
    followingCount: data.following_count,
    mutualCount: data.mutual_count,
    topFollowers: data.top_followers.map((user) => ({
      login: user.login,
      avatarUrl: user.avatar_url,
    })),
    topFollowing: data.top_following.map((user) => ({
      login: user.login,
      avatarUrl: user.avatar_url,
    })),
  };
}

function languagesApiToRecord(languages: LanguagesApiResponse["languages"]): Record<string, number> {
  return Object.fromEntries(languages.map(({ language, bytes }) => [language, bytes]));
}

function getDefaultHeatmapYear(contributions: ContributionsPayload | null): number {
  if (contributions?.years.length) {
    return contributions.years[0];
  }
  return new Date().getUTCFullYear();
}

function buildActivitySection(
  events: GitHubEvent[],
  contributions: ContributionsPayload | null = null,
): ActivitySection {
  const items = events
    .filter((event) => DASHBOARD_ACTIVITY_EVENT_TYPES.has(event.type))
    .map(formatActivityItem)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 50);

  const defaultYear = getDefaultHeatmapYear(contributions);
  const officialHeatmap =
    contributions?.rollingYear.heatmap ?? contributions?.heatmapByYear[defaultYear];

  return {
    items,
    groupedByDate: groupActivitiesByDate(items),
    commitFrequency: buildCommitFrequency(events),
    heatmap: officialHeatmap ?? [],
    events,
    officialHeatmapByYear: contributions?.heatmapByYear,
    contributionYears: contributions?.years,
    contributionTotalsByYear: contributions?.totalsByYear,
    rollingYearContributions: contributions?.rollingYear,
  };
}

export type DashboardProfileResult = {
  profile: UserProfile | null;
  error: string | null;
  resetAt?: string | null;
  cacheStatus?: CacheStatus;
};

export type DashboardActivityResult = {
  activity: ActivitySection | null;
  error: string | null;
  cacheStatus?: CacheStatus;
};

export type DashboardLanguagesResult = {
  languages: LanguageBreakdown[];
  error: string | null;
};

export type DashboardReposResult = {
  repos: ReposSection | null;
  error: string | null;
};

export type DashboardStreaksResult = {
  streaks: StreakData | null;
  weeklyData: WeeklyCommit[];
  error: string | null;
};

export type DashboardNetworkResult = {
  network: NetworkStats | null;
  error: string | null;
};

export type DashboardStarredResult = {
  starred: StarredSection | null;
  error: string | null;
};

/** Fetches the GitHub user profile for the dashboard sidebar. */
export async function fetchDashboardProfile(
  username: string,
): Promise<DashboardProfileResult> {
  const result = await fetchGithubSection<UserProfile>("profile", username.trim());

  if (result.data) {
    return {
      profile: result.data,
      error: null,
      cacheStatus: result.cacheStatus,
    };
  }

  return {
    profile: null,
    error: result.error,
    resetAt: result.resetAt ?? undefined,
    cacheStatus: result.cacheStatus,
  };
}

const getGithubEventsSection = cache((username: string) =>
  fetchGithubSection<EventsCachePayload>("activity", username.trim()),
);

const getGithubContributionsSection = cache((username: string) =>
  fetchGithubSection<ContributionsPayload>("contributions", username.trim()),
);

/** Fetches public events and official GitHub contribution calendar data. */
export async function fetchDashboardActivity(
  username: string,
): Promise<DashboardActivityResult> {
  const [eventsResult, contributionsResult] = await Promise.all([
    getGithubEventsSection(username),
    getGithubContributionsSection(username),
  ]);

  const hasOfficialContributions = Boolean(
    contributionsResult.data?.rollingYear?.heatmap?.length ||
      contributionsResult.data?.heatmapByYear,
  );

  const cacheStatus =
    eventsResult.cacheStatus === "STALE" || contributionsResult.cacheStatus === "STALE"
      ? "STALE"
      : (contributionsResult.cacheStatus ?? eventsResult.cacheStatus);

  if (hasOfficialContributions || eventsResult.data?.events) {
    return {
      activity: buildActivitySection(
        eventsResult.data?.events ?? [],
        contributionsResult.data,
      ),
      error: hasOfficialContributions ? null : contributionsResult.error,
      cacheStatus,
    };
  }

  return {
    activity: null,
    error: contributionsResult.error ?? eventsResult.error,
    cacheStatus,
  };
}

/** Fetches language byte breakdown across top repositories. */
export async function fetchDashboardLanguages(
  username: string,
): Promise<DashboardLanguagesResult> {
  const result = await fetchGithubSection<LanguagesApiResponse>(
    "languages",
    username.trim(),
  );

  if (result.data) {
    return {
      languages: computeLanguageBreakdown(languagesApiToRecord(result.data.languages)),
      error: null,
    };
  }

  return { languages: [], error: result.error };
}

/** Fetches ranked public repositories. */
export async function fetchDashboardRepos(username: string): Promise<DashboardReposResult> {
  const result = await fetchGithubSection<ReposApiResponse>("repos", username.trim());

  if (result.data) {
    return {
      repos: {
        repos: rankRepos(result.data.repos),
        languagesSummary: result.data.languages_summary,
        totalFetched: result.data.total_fetched,
        pages: result.data.pages,
      },
      error: null,
    };
  }

  return { repos: null, error: result.error };
}

/** Fetches streak metrics (from official contributions when available, otherwise events or streaks API). */
export async function fetchDashboardStreaks(
  username: string,
): Promise<DashboardStreaksResult> {
  const [eventsResult, contributionsResult] = await Promise.all([
    getGithubEventsSection(username),
    getGithubContributionsSection(username),
  ]);

  if (contributionsResult.data?.activeDates.length) {
    const activeDays = new Set(contributionsResult.data.activeDates);
    const weeklyData =
      eventsResult.data?.events != null
        ? buildCommitFrequency(eventsResult.data.events).byWeek
        : [];
    return {
      streaks: {
        ...calculateStreaksFromActiveDays(activeDays),
        consistencyScore: computeConsistencyScore(weeklyData),
      },
      weeklyData,
      error: null,
    };
  }

  if (eventsResult.data?.events) {
    const weeklyData = buildCommitFrequency(eventsResult.data.events).byWeek;
    return {
      streaks: {
        ...calculateStreaks(eventsResult.data.events),
        consistencyScore: computeConsistencyScore(weeklyData),
      },
      weeklyData,
      error: null,
    };
  }

  if (isGithubRateLimitErrorMessage(eventsResult.error)) {
    return { streaks: null, weeklyData: [], error: eventsResult.error };
  }

  const streaksResult = await fetchGithubSection<StreaksApiResponse>(
    "streaks",
    username.trim(),
  );

  if (streaksResult.data) {
    return {
      streaks: {
        ...mapStreaksApiResponse(streaksResult.data),
        consistencyScore: computeConsistencyScore([]),
      },
      weeklyData: [],
      error: null,
    };
  }

  return { streaks: null, weeklyData: [], error: streaksResult.error };
}

/** Fetches follower / following network summary. */
export async function fetchDashboardNetwork(
  username: string,
): Promise<DashboardNetworkResult> {
  const result = await fetchGithubSection<NetworkApiResponse>("network", username.trim());

  if (result.data) {
    return { network: mapNetworkApiResponse(result.data), error: null };
  }

  return { network: null, error: result.error };
}

/** Fetches starred repositories. */
export async function fetchDashboardStarred(
  username: string,
): Promise<DashboardStarredResult> {
  const result = await fetchGithubSection<StarsApiResponse>("starred", username.trim());

  if (result.data) {
    return {
      starred: {
        repos: result.data.repos,
        totalStarredCount: result.data.total_starred_count,
      },
      error: null,
    };
  }

  return { starred: null, error: result.error };
}

const ALL_SECTIONS: readonly DashboardSection[] = [
  "profile",
  "repos",
  "languages",
  "activity",
  "contributions",
  "streaks",
  "network",
  "starred",
] as const;

/** Aggregates all dashboard sections directly on the server (used for JSON export). */
export async function aggregateDashboardData(username: string): Promise<DashboardData> {
  const trimmedUsername = username.trim();
  const errors: DashboardSectionError[] = [];

  const settled = await Promise.all(
    ALL_SECTIONS.map((section) => fetchGithubSection<unknown>(section, trimmedUsername)),
  );

  const results = new Map<DashboardSection, FetchSectionResult<unknown>>();
  for (const outcome of settled) {
    results.set(outcome.section, outcome);
  }

  const getResult = <T>(section: DashboardSection): FetchSectionResult<T> =>
    results.get(section) as FetchSectionResult<T>;

  const profileResult = getResult<UserProfile>("profile");
  const profile = profileResult.data ?? null;
  if (!profile && profileResult.error) {
    errors.push({
      section: "profile",
      message: profileResult.error,
      resetAt: profileResult.resetAt ?? undefined,
    });
  }

  const reposResult = getResult<ReposApiResponse>("repos");
  const repos: ReposSection | null = reposResult.data
    ? {
        repos: rankRepos(reposResult.data.repos),
        languagesSummary: reposResult.data.languages_summary,
        totalFetched: reposResult.data.total_fetched,
        pages: reposResult.data.pages,
      }
    : null;
  if (!repos && reposResult.error) {
    errors.push({ section: "repos", message: reposResult.error });
  }

  const languagesResult = getResult<LanguagesApiResponse>("languages");
  const languages: LanguageBreakdown[] | null = languagesResult.data
    ? computeLanguageBreakdown(languagesApiToRecord(languagesResult.data.languages))
    : null;
  if (!languages && languagesResult.error) {
    errors.push({ section: "languages", message: languagesResult.error });
  }

  const eventsResult = getResult<EventsCachePayload>("activity");
  const contributionsResult = getResult<ContributionsPayload>("contributions");
  const hasOfficialContributions = Boolean(
    contributionsResult.data?.rollingYear?.heatmap?.length ||
      contributionsResult.data?.heatmapByYear,
  );
  let activity: ActivitySection | null = null;
  if (eventsResult.data?.events || hasOfficialContributions) {
    activity = buildActivitySection(eventsResult.data?.events ?? [], contributionsResult.data);
  } else if (eventsResult.error) {
    errors.push({ section: "activity", message: eventsResult.error });
  }

  const streaksResult = getResult<StreaksApiResponse>("streaks");
  let streaks: StreakData | null = null;
  if (contributionsResult.data?.activeDates.length) {
    const activeDays = new Set(contributionsResult.data.activeDates);
    const weeklyData = activity?.commitFrequency.byWeek ?? [];
    streaks = {
      ...calculateStreaksFromActiveDays(activeDays),
      consistencyScore: computeConsistencyScore(weeklyData),
    };
  } else if (eventsResult.data?.events) {
    const weeklyData = activity?.commitFrequency.byWeek ?? [];
    streaks = {
      ...calculateStreaks(eventsResult.data.events),
      consistencyScore: computeConsistencyScore(weeklyData),
    };
  } else if (streaksResult.data) {
    streaks = {
      ...mapStreaksApiResponse(streaksResult.data),
      consistencyScore: computeConsistencyScore([]),
    };
  } else if (streaksResult.error) {
    errors.push({ section: "streaks", message: streaksResult.error });
  }

  const networkResult = getResult<NetworkApiResponse>("network");
  const network = networkResult.data ? mapNetworkApiResponse(networkResult.data) : null;
  if (!network && networkResult.error) {
    errors.push({ section: "network", message: networkResult.error });
  }

  const starredResult = getResult<StarsApiResponse>("starred");
  const starred: StarredSection | null = starredResult.data
    ? {
        repos: starredResult.data.repos,
        totalStarredCount: starredResult.data.total_starred_count,
      }
    : null;
  if (!starred && starredResult.error) {
    errors.push({ section: "starred", message: starredResult.error });
  }

  const isStale = settled.some((r) => r.cacheStatus === "STALE");
  const cacheMeta: DashboardCacheMeta = {
    lastUpdated: new Date(Date.now() - (isStale ? (DASHBOARD_FRESH_MAX_AGE_SECONDS + 1) * 1000 : 0)).toISOString(),
    isStale,
  };

  return {
    username: trimmedUsername,
    profile,
    repos,
    languages,
    activity,
    streaks,
    network,
    starred,
    errors,
    cacheMeta,
  };
}

import "server-only";

import { getPushEventCommitCount } from "@/lib/analytics-client";
import {
  cache,
  CacheKeys,
  cacheWithSWR,
  type CacheStatus,
  redis,
} from "@/lib/cache";
import { type ContributionsPayload, fetchUserContributions } from "@/lib/contributions";
import {
  getISOWeekLabel,
  getLast52ISOWeeks,
  MS_PER_DAY,
  startOfUTCDay,
  toUTCDateKey,
} from "@/lib/date-utils";
import { GitHubClient } from "@/lib/github";
import { fetchGitHub } from "@/lib/github-fetch";
import { UserNotFoundError } from "@/lib/github-route";
import {
  extractGitHubRateLimitResetAt,
  isGitHubRateLimitResponse,
  isRateLimitEnforced,
  shouldRejectGitHubRateLimit,
} from "@/lib/rate-limit-env";
import {
  buildStreakTimeline,
  type StreakTimelineApiPoint,
  streakTimelineToApi,
} from "@/lib/streak-timeline";
import { GITHUB_API_TIMEOUT_MS, withTimeout } from "@/lib/timeout";
import type { GitHubEvent, RepoSummary, UserProfile } from "@/types/github";

export class RateLimitExceededError extends Error {
  constructor(public resetAt: string | null) {
    super("Rate limit exceeded");
    this.name = "RateLimitExceededError";
  }
}

export interface ServiceResult<T> {
  data: T;
  status: CacheStatus;
}

export interface ReposApiResponse {
  repos: RepoSummary[];
  languages_summary: Record<string, number>;
  total_fetched: number;
  pages: number;
}

export interface LanguagesApiResponse {
  languages: Array<{ language: string; bytes: number; percentage: number }>;
  total_bytes: number;
}

export type SupportedEventType =
  | "PushEvent"
  | "PullRequestEvent"
  | "IssuesEvent"
  | "CreateEvent"
  | "WatchEvent"
  | "ForkEvent";

export interface EventsCachePayload {
  activities: Array<{
    id: string;
    type: SupportedEventType;
    repo: string;
    createdAt: string;
    payload: Record<string, unknown> | { commitCount: number; firstCommitMessage: string | null } | null;
  }>;
  events: GitHubEvent[];
  commits_by_weekday: number[];
  commits_by_hour: number[];
  commits_by_week: Array<{ week: string; count: number }>;
}

export interface StreaksApiResponse {
  current_streak: number;
  longest_streak: number;
  total_active_days: number;
  last_active_date: string | null;
  timeline: StreakTimelineApiPoint[];
}

export interface NetworkApiResponse {
  followers_count: number;
  following_count: number;
  mutual_count: number;
  top_followers: Array<{ login: string; avatar_url: string }>;
  top_following: Array<{ login: string; avatar_url: string }>;
}

export interface StarsApiResponse {
  repos: Array<{
    full_name: string;
    description: string | null;
    stargazers_count: number;
    language: string | null;
    html_url: string;
    owner: { avatar_url: string };
  }>;
  total_starred_count: number;
}

interface GitHubRepoRaw {
  name: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  language: string | null;
  html_url: string;
  created_at: string;
  updated_at: string;
  topics?: string[];
  owner: { login: string };
}

const SUPPORTED_TYPES: readonly SupportedEventType[] = [
  "PushEvent",
  "PullRequestEvent",
  "IssuesEvent",
  "CreateEvent",
  "WatchEvent",
  "ForkEvent",
];

function isSupportedEventType(type: string): type is SupportedEventType {
  return SUPPORTED_TYPES.includes(type as SupportedEventType);
}

function mapEventPayload(event: GitHubEvent) {
  if (!event.payload) {
    return null;
  }

  if (event.type === "PushEvent") {
    return {
      commitCount: getPushEventCommitCount(event.payload),
      firstCommitMessage: null,
    };
  }

  return event.payload;
}

export async function fetchUserProfileUncached(username: string): Promise<UserProfile> {
  const userResponse = await fetchGitHub(`/users/${encodeURIComponent(username)}`);

  if (userResponse.status === 404) {
    throw new UserNotFoundError();
  }

  if (shouldRejectGitHubRateLimit(userResponse)) {
    throw new RateLimitExceededError(extractGitHubRateLimitResetAt(userResponse));
  }

  if (isGitHubRateLimitResponse(userResponse) && !isRateLimitEnforced()) {
    const cached = await redis.get<UserProfile>(CacheKeys.user(username));
    if (cached) {
      return cached;
    }
  }

  if (!userResponse.ok) {
    const errorBody = await userResponse.text();
    throw new Error(
      `GitHub API request failed (${userResponse.status} ${userResponse.statusText}): ${errorBody}`,
    );
  }

  const user = (await userResponse.json()) as UserProfile;

  return {
    login: user.login,
    name: user.name,
    avatar_url: user.avatar_url,
    bio: user.bio,
    company: user.company,
    location: user.location,
    public_repos: user.public_repos,
    public_gists: user.public_gists,
    followers: user.followers,
    following: user.following,
    created_at: user.created_at,
    blog: user.blog,
    twitter_username: user.twitter_username,
  };
}

export async function getCachedUserProfile(
  username: string,
  options?: { skipWrite?: boolean },
): Promise<ServiceResult<UserProfile>> {
  return cacheWithSWR(
    CacheKeys.user(username),
    () => withTimeout(fetchUserProfileUncached(username), GITHUB_API_TIMEOUT_MS),
    300,
    3000,
    options,
  );
}

export async function fetchUserReposUncached(username: string): Promise<ReposApiResponse> {
  const github = new GitHubClient();
  const { data: repos, totalFetched, pages } = await github.fetchPaginated<GitHubRepoRaw>(
    `/users/${encodeURIComponent(username)}/repos`,
    { per_page: 100, page: 1, type: "public", sort: "updated" },
    3,
  );

  const languagesSummary: Record<string, number> = {};
  for (const repo of repos) {
    if (repo.language) {
      languagesSummary[repo.language] = (languagesSummary[repo.language] ?? 0) + 1;
    }
  }

  const topRepos: RepoSummary[] = repos
    .slice()
    .sort((a, b) => b.stargazers_count - a.stargazers_count)
    .slice(0, 20)
    .map((repo) => ({
      name: repo.name,
      description: repo.description,
      stargazers_count: repo.stargazers_count,
      forks_count: repo.forks_count,
      language: repo.language,
      html_url: repo.html_url,
      created_at: repo.created_at,
      updated_at: repo.updated_at,
      topics: repo.topics ?? [],
    }));

  return {
    repos: topRepos,
    languages_summary: languagesSummary,
    total_fetched: totalFetched,
    pages,
  };
}

export async function getCachedUserRepos(
  username: string,
  options?: { skipWrite?: boolean },
): Promise<ServiceResult<ReposApiResponse>> {
  return cache(
    CacheKeys.repos(username),
    () => withTimeout(fetchUserReposUncached(username), GITHUB_API_TIMEOUT_MS),
    600,
    options,
  );
}

export async function fetchUserLanguagesUncached(username: string): Promise<LanguagesApiResponse> {
  const github = new GitHubClient();
  const { data: repos } = await github.fetchPaginated<GitHubRepoRaw>(
    `/users/${encodeURIComponent(username)}/repos`,
    { per_page: 100, page: 1, type: "public", sort: "updated" },
    2,
  );

  const topRepos = repos
    .slice()
    .sort((a, b) => b.stargazers_count - a.stargazers_count)
    .slice(0, 10);

  const settledResults = await Promise.allSettled(
    topRepos.map(async (repo) => {
      const response = await fetchGitHub(
        `/repos/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}/languages`,
      );
      if (!response.ok) {
        throw new Error(`Failed to fetch languages for ${repo.owner.login}/${repo.name}`);
      }
      return (await response.json()) as Record<string, number>;
    }),
  );

  const totalsByLanguage: Record<string, number> = {};
  for (const result of settledResults) {
    if (result.status !== "fulfilled") {
      continue;
    }
    for (const [language, bytes] of Object.entries(result.value)) {
      totalsByLanguage[language] = (totalsByLanguage[language] ?? 0) + bytes;
    }
  }

  const totalBytes = Object.values(totalsByLanguage).reduce((sum, value) => sum + value, 0);
  const languages = Object.entries(totalsByLanguage)
    .map(([language, bytes]) => ({
      language,
      bytes,
      percentage: totalBytes === 0 ? 0 : Number(((bytes / totalBytes) * 100).toFixed(2)),
    }))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 10);

  return { languages, total_bytes: totalBytes };
}

export async function getCachedUserLanguages(
  username: string,
  options?: { skipWrite?: boolean },
): Promise<ServiceResult<LanguagesApiResponse>> {
  return cache(
    CacheKeys.languages(username),
    () => withTimeout(fetchUserLanguagesUncached(username), GITHUB_API_TIMEOUT_MS),
    1800,
    options,
  );
}

export async function fetchUserEventsUncached(username: string): Promise<EventsCachePayload> {
  const github = new GitHubClient();
  // GitHub caps public events at 300; 100/page × 3 pages cuts API calls & latency by ~3x vs 30×10.
  const { data: events } = await github.fetchPaginated<GitHubEvent>(
    `/users/${encodeURIComponent(username)}/events/public`,
    { per_page: 100, page: 1 },
    3,
  );

  const supportedEvents = events.filter(
    (event): event is GitHubEvent & { type: SupportedEventType } =>
      isSupportedEventType(event.type),
  );

  const activities = supportedEvents
    .map((event) => ({
      id: event.id,
      type: event.type,
      repo: event.repo.name,
      createdAt: event.created_at,
      payload: mapEventPayload(event),
    }))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 50);

  const commitsByWeekday = Array<number>(7).fill(0);
  const commitsByHour = Array<number>(24).fill(0);
  const commitsByWeek = getLast52ISOWeeks(new Date());
  const weekIndexByLabel = new Map(commitsByWeek.map((entry, index) => [entry.week, index]));

  for (const event of events) {
    if (event.type !== "PushEvent") {
      continue;
    }

    const commitCount = getPushEventCommitCount(event.payload);
    if (commitCount <= 0) {
      continue;
    }

    const timestamp = new Date(event.created_at);
    if (Number.isNaN(timestamp.getTime())) {
      continue;
    }

    commitsByWeekday[timestamp.getUTCDay()] += commitCount;
    commitsByHour[timestamp.getUTCHours()] += commitCount;

    const weekIndex = weekIndexByLabel.get(getISOWeekLabel(timestamp));
    if (weekIndex !== undefined) {
      commitsByWeek[weekIndex].count += commitCount;
    }
  }

  return {
    activities,
    events: supportedEvents,
    commits_by_weekday: commitsByWeekday,
    commits_by_hour: commitsByHour,
    commits_by_week: commitsByWeek,
  };
}

export async function getCachedUserEvents(
  username: string,
  options?: { skipWrite?: boolean },
): Promise<ServiceResult<EventsCachePayload>> {
  return cacheWithSWR(
    CacheKeys.events(username),
    () => withTimeout(fetchUserEventsUncached(username), GITHUB_API_TIMEOUT_MS),
    180,
    1800,
    options,
  );
}

export async function fetchUserContributionsUncached(
  username: string,
  options?: { onUserNotFound?: () => never },
): Promise<ContributionsPayload> {
  const cachedProfile = await redis.get<UserProfile>(CacheKeys.user(username));
  return fetchUserContributions(username, {
    ...options,
    createdAt: cachedProfile?.created_at,
  });
}

export async function getCachedUserContributions(
  username: string,
  options?: { skipWrite?: boolean; onUserNotFound?: () => never },
): Promise<ServiceResult<ContributionsPayload>> {
  return cacheWithSWR(
    CacheKeys.contributions(username),
    () =>
      withTimeout(
        fetchUserContributionsUncached(username, {
          onUserNotFound: options?.onUserNotFound,
        }),
        GITHUB_API_TIMEOUT_MS,
      ),
    300,
    3600,
    options,
  );
}

export async function fetchUserStreaksUncached(username: string): Promise<StreaksApiResponse> {
  const github = new GitHubClient();
  const { data: events } = await github.fetchPaginated<GitHubEvent>(
    `/users/${encodeURIComponent(username)}/events/public`,
    { per_page: 100, page: 1 },
    3,
  );

  const todayUtc = startOfUTCDay(new Date());
  const yearAgoUtc = new Date(todayUtc.getTime() - 364 * MS_PER_DAY);
  const yearAgoKey = toUTCDateKey(yearAgoUtc);
  const todayKey = toUTCDateKey(todayUtc);

  const activeDays = new Set<string>();
  for (const event of events) {
    if (event.type !== "PushEvent" || getPushEventCommitCount(event.payload) <= 0) {
      continue;
    }
    const eventDate = new Date(event.created_at);
    if (Number.isNaN(eventDate.getTime())) {
      continue;
    }
    const dayKey = toUTCDateKey(eventDate);
    if (dayKey >= yearAgoKey && dayKey <= todayKey) {
      activeDays.add(dayKey);
    }
  }

  let currentStreak = 0;
  let cursor = new Date(todayUtc);
  if (!activeDays.has(todayKey)) {
    const yesterday = new Date(todayUtc);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    if (activeDays.has(toUTCDateKey(yesterday))) {
      cursor = yesterday;
    }
  }
  while (cursor >= yearAgoUtc && activeDays.has(toUTCDateKey(cursor))) {
    currentStreak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  let longestStreak = 0;
  let runningStreak = 0;
  const streakCursor = new Date(yearAgoUtc);
  while (streakCursor <= todayUtc) {
    if (activeDays.has(toUTCDateKey(streakCursor))) {
      runningStreak += 1;
      longestStreak = Math.max(longestStreak, runningStreak);
    } else {
      runningStreak = 0;
    }
    streakCursor.setUTCDate(streakCursor.getUTCDate() + 1);
  }

  const sortedActiveDates = [...activeDays].sort();
  const lastActiveDate =
    sortedActiveDates.length > 0 ? sortedActiveDates[sortedActiveDates.length - 1] : null;
  const timeline = buildStreakTimeline(activeDays, todayUtc);

  return {
    current_streak: currentStreak,
    longest_streak: longestStreak,
    total_active_days: activeDays.size,
    last_active_date: lastActiveDate,
    timeline: streakTimelineToApi(timeline),
  };
}

export async function getCachedUserStreaks(
  username: string,
  options?: { skipWrite?: boolean },
): Promise<ServiceResult<StreaksApiResponse>> {
  return cache(
    CacheKeys.streaks(username),
    () => withTimeout(fetchUserStreaksUncached(username), GITHUB_API_TIMEOUT_MS),
    300,
    options,
  );
}

const SECONDARY_FETCH_TIMEOUT_MS = 3000;
const TOP_NETWORK_SIZE = 6;

interface GitHubListUser {
  login: string;
  avatar_url: string;
}

async function withGracefulTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<null>((resolve) => {
    timeoutId = setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

async function fetchRelationshipPage(
  username: string,
  relationship: "followers" | "following",
): Promise<GitHubListUser[]> {
  const response = await fetchGitHub(
    `/users/${encodeURIComponent(username)}/${relationship}?per_page=100&page=1`,
  );

  if (response.status === 404) {
    return [];
  }

  if (isGitHubRateLimitResponse(response)) {
    if (shouldRejectGitHubRateLimit(response)) {
      throw Object.assign(new Error("Rate limit exceeded"), {
        rateLimited: true,
        resetAt: extractGitHubRateLimitResetAt(response),
      });
    }
    return [];
  }

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `GitHub API request failed (${response.status} ${response.statusText}): ${errorBody}`,
    );
  }

  return (await response.json()) as GitHubListUser[];
}

export async function fetchUserNetworkUncached(username: string): Promise<NetworkApiResponse> {
  const userResponse = await fetchGitHub(`/users/${encodeURIComponent(username)}`);

  if (userResponse.status === 404) {
    throw new UserNotFoundError();
  }

  if (shouldRejectGitHubRateLimit(userResponse)) {
    throw new RateLimitExceededError(extractGitHubRateLimitResetAt(userResponse));
  }

  if (!userResponse.ok) {
    const errorBody = await userResponse.text();
    throw new Error(
      `GitHub API request failed (${userResponse.status} ${userResponse.statusText}): ${errorBody}`,
    );
  }

  const user = (await userResponse.json()) as { followers: number; following: number };

  const [followersPage, followingPage] = await Promise.all([
    withGracefulTimeout(fetchRelationshipPage(username, "followers"), SECONDARY_FETCH_TIMEOUT_MS),
    withGracefulTimeout(fetchRelationshipPage(username, "following"), SECONDARY_FETCH_TIMEOUT_MS),
  ]);

  const followers = followersPage ?? [];
  const following = followingPage ?? [];
  const followingLogins = new Set(following.map((u) => u.login));
  const mutualCount = followers.filter((u) => followingLogins.has(u.login)).length;

  return {
    followers_count: user.followers,
    following_count: user.following,
    mutual_count: mutualCount,
    top_followers: followers.slice(0, TOP_NETWORK_SIZE).map((u) => ({
      login: u.login,
      avatar_url: u.avatar_url,
    })),
    top_following: following.slice(0, TOP_NETWORK_SIZE).map((u) => ({
      login: u.login,
      avatar_url: u.avatar_url,
    })),
  };
}

export async function getCachedUserNetwork(
  username: string,
  options?: { skipWrite?: boolean },
): Promise<ServiceResult<NetworkApiResponse>> {
  return cache(
    CacheKeys.network(username),
    () => withTimeout(fetchUserNetworkUncached(username), GITHUB_API_TIMEOUT_MS),
    600,
    options,
  );
}

interface GitHubStarredRepoRaw {
  full_name: string;
  description: string | null;
  stargazers_count: number;
  language: string | null;
  html_url: string;
  owner: { avatar_url: string };
}

function getLastPageFromLinkHeader(linkHeader: string | null): number | null {
  if (!linkHeader) {
    return null;
  }
  const lastLink = linkHeader.split(",").find((link) => link.includes('rel="last"'));
  if (!lastLink) {
    return null;
  }
  const match = lastLink.match(/<([^>]+)>/);
  const lastUrl = match?.[1];
  if (!lastUrl) {
    return null;
  }
  const page = new URL(lastUrl).searchParams.get("page");
  if (!page) {
    return null;
  }
  const parsed = Number.parseInt(page, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

async function fetchTotalStarredCount(starredUrlTemplate: string): Promise<number> {
  const starredBaseUrl = starredUrlTemplate.replace("{/owner}{/repo}", "");
  const response = await fetchGitHub(`${starredBaseUrl}?per_page=1&page=1`);

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `GitHub API request failed (${response.status} ${response.statusText}): ${errorBody}`,
    );
  }

  const entries = (await response.json()) as unknown[];
  const lastPage = getLastPageFromLinkHeader(response.headers.get("link"));
  return lastPage ?? entries.length;
}

export async function fetchUserStarsUncached(username: string): Promise<StarsApiResponse> {
  const github = new GitHubClient();
  const [{ data: starredRepos }, userResponse] = await Promise.all([
    github.fetchPaginated<GitHubStarredRepoRaw>(
      `/users/${encodeURIComponent(username)}/starred`,
      { per_page: 30, page: 1 },
      2,
    ),
    fetchGitHub(`/users/${encodeURIComponent(username)}`),
  ]);

  if (userResponse.status === 404) {
    throw new UserNotFoundError();
  }

  if (!userResponse.ok) {
    const errorBody = await userResponse.text();
    throw new Error(
      `GitHub API request failed (${userResponse.status} ${userResponse.statusText}): ${errorBody}`,
    );
  }

  const profile = (await userResponse.json()) as { starred_url: string };
  const totalStarredCount = await fetchTotalStarredCount(profile.starred_url);

  const topStarred = starredRepos
    .slice()
    .sort((a, b) => b.stargazers_count - a.stargazers_count)
    .slice(0, 20)
    .map((repo) => ({
      full_name: repo.full_name,
      description: repo.description,
      stargazers_count: repo.stargazers_count,
      language: repo.language,
      html_url: repo.html_url,
      owner: { avatar_url: repo.owner.avatar_url },
    }));

  return {
    repos: topStarred,
    total_starred_count: totalStarredCount,
  };
}

export async function getCachedUserStars(
  username: string,
  options?: { skipWrite?: boolean },
): Promise<ServiceResult<StarsApiResponse>> {
  return cache(
    CacheKeys.stars(username),
    () => withTimeout(fetchUserStarsUncached(username), GITHUB_API_TIMEOUT_MS),
    3600,
    options,
  );
}

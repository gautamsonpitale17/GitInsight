import { getPushEventCommitCount } from "@/lib/analytics-client";
import type { CompletenessResult } from "@/lib/analytics-types";
import {
  getISOWeekLabel,
  getLast52ISOWeeks,
  MS_PER_DAY,
  startOfUTCDay,
  toUTCDateKey,
} from "@/lib/date-utils";
import { buildStreakTimeline } from "@/lib/streak-timeline";
import type {
  ActivityItem,
  ActivityType,
  CommitFrequency,
  GitHubEvent,
  RepoSummary,
  StreakData,
  UserProfile,
} from "@/types/github";

const STAR_CAP = 5000;
const FORK_CAP = 5000;
const STREAK_WINDOW_DAYS = 365;

function formatPushDescription(repo: string, payload?: Record<string, unknown>): string {
  const n = getPushEventCommitCount(payload);
  const label = n === 1 ? "commit" : "commits";
  return `Pushed ${n} ${label} to ${repo}`;
}

/** Aggregates push commit counts by weekday, hour, and ISO week (last 52 weeks). */
export function buildCommitFrequency(
  events: GitHubEvent[],
  referenceDate = new Date(),
): CommitFrequency {
  const byWeekday = Array<number>(7).fill(0);
  const byHour = Array<number>(24).fill(0);
  const byWeek = getLast52ISOWeeks(referenceDate);
  const weekIndexByLabel = new Map(byWeek.map((entry, index) => [entry.week, index]));

  for (const event of events) {
    if (event.type !== "PushEvent") {
      continue;
    }

    const commitCount = getPushEventCommitCount(event.payload);
    const timestamp = new Date(event.created_at);
    if (Number.isNaN(timestamp.getTime())) {
      continue;
    }

    byWeekday[timestamp.getUTCDay()] += commitCount;
    byHour[timestamp.getUTCHours()] += commitCount;

    const weekIndex = weekIndexByLabel.get(getISOWeekLabel(timestamp));
    if (weekIndex !== undefined) {
      byWeek[weekIndex].count += commitCount;
    }
  }

  return { byWeekday, byHour, byWeek };
}

const EVENT_TYPE_TO_ACTIVITY: Record<string, ActivityType> = {
  PushEvent: "push",
  PullRequestEvent: "pr",
  IssuesEvent: "issue",
  CreateEvent: "create",
  WatchEvent: "star",
  ForkEvent: "fork",
};

function payloadString(payload: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = payload?.[key];
  return typeof value === "string" ? value : undefined;
}

function formatPullRequestDescription(repo: string, payload?: Record<string, unknown>): string {
  const action = payloadString(payload, "action");
  if (action === "opened") {
    return `Opened PR in ${repo}`;
  }
  if (action === "closed") {
    const pullRequest = payload?.pull_request;
    if (
      pullRequest &&
      typeof pullRequest === "object" &&
      "merged" in pullRequest &&
      pullRequest.merged === true
    ) {
      return `Merged PR in ${repo}`;
    }
    return `Closed PR in ${repo}`;
  }
  return `Opened/merged PR in ${repo}`;
}

function formatIssuesDescription(repo: string, payload?: Record<string, unknown>): string {
  const action = payloadString(payload, "action");
  if (action === "opened") {
    return `Opened issue in ${repo}`;
  }
  if (action === "closed") {
    return `Closed issue in ${repo}`;
  }
  return `Opened/closed issue in ${repo}`;
}

function formatCreateDescription(repo: string, payload?: Record<string, unknown>): string {
  const refType = payloadString(payload, "ref_type") ?? "resource";
  const ref = payloadString(payload, "ref");
  const refLabel = ref ? ` ${ref}` : "";
  return `Created ${refType}${refLabel} in ${repo}`;
}

function formatActivityDescription(event: GitHubEvent): string {
  const repo = event.repo.name;

  switch (event.type) {
    case "PushEvent":
      return formatPushDescription(repo, event.payload);
    case "PullRequestEvent":
      return formatPullRequestDescription(repo, event.payload);
    case "IssuesEvent":
      return formatIssuesDescription(repo, event.payload);
    case "CreateEvent":
      return formatCreateDescription(repo, event.payload);
    case "WatchEvent":
      return `Starred ${repo}`;
    case "ForkEvent":
      return `Forked ${repo}`;
    default:
      return `${event.type} in ${repo}`;
  }
}

export function formatActivityItem(event: GitHubEvent): ActivityItem {
  const type = EVENT_TYPE_TO_ACTIVITY[event.type] ?? "push";

  return {
    id: event.id,
    type,
    repo: event.repo.name,
    createdAt: event.created_at,
    description: formatActivityDescription(event),
  };
}

function normalizeCount(count: number, cap: number): number {
  if (cap <= 0) {
    return 0;
  }
  return (Math.min(Math.max(count, 0), cap) / cap) * 100;
}

function daysSince(isoDate: string, referenceDate = new Date()): number {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return Number.POSITIVE_INFINITY;
  }
  const diffMs = referenceDate.getTime() - date.getTime();
  return Math.max(0, Math.floor(diffMs / MS_PER_DAY));
}

function getRecencyBonus(daysSinceLastPush: number): number {
  if (daysSinceLastPush < 30) {
    return 100;
  }
  if (daysSinceLastPush < 90) {
    return 70;
  }
  if (daysSinceLastPush < 180) {
    return 40;
  }
  return 0;
}

/** Weighted 0–100 score from stars, forks, and push recency (`updated_at`). */
export function scoreRepo(repo: RepoSummary, referenceDate = new Date()): number {
  const stars = normalizeCount(repo.stargazers_count, STAR_CAP);
  const forks = normalizeCount(repo.forks_count, FORK_CAP);
  const recencyBonus = getRecencyBonus(daysSince(repo.updated_at, referenceDate));

  const score = stars * 0.5 + forks * 0.3 + recencyBonus * 0.2;
  return Math.min(100, Math.max(0, score));
}

/** Repos sorted by `scoreRepo` descending (highest first). */
export function rankRepos(repos: RepoSummary[]): RepoSummary[] {
  return repos.slice().sort((a, b) => scoreRepo(b) - scoreRepo(a));
}

const STANDARD_QUANTILE_RANKS = [5, 25, 50, 75, 95] as const;

export function computePercentile(value: number, distribution: number[]): number {
  if (distribution.length === 0) {
    return 0;
  }

  const sorted = [...distribution].sort((a, b) => a - b);
  const n = sorted.length;
  const ranks: number[] =
    n === STANDARD_QUANTILE_RANKS.length
      ? [...STANDARD_QUANTILE_RANKS]
      : sorted.map((_, index) => (index / (n - 1)) * 100);

  const v = Math.max(0, value);

  if (v <= sorted[0]) {
    if (sorted[0] <= 0) {
      return ranks[0];
    }
    return (v / sorted[0]) * ranks[0];
  }

  if (v >= sorted[n - 1]) {
    if (v === sorted[n - 1]) {
      return ranks[n - 1];
    }
    if (sorted[n - 1] <= 0) {
      return 100;
    }
    const extrapolated =
      ranks[n - 1] + ((v - sorted[n - 1]) / sorted[n - 1]) * (100 - ranks[n - 1]);
    return Math.min(100, extrapolated);
  }

  for (let i = 0; i < n - 1; i += 1) {
    if (v <= sorted[i + 1]) {
      const span = sorted[i + 1] - sorted[i];
      if (span <= 0) {
        return ranks[i + 1];
      }
      const t = (v - sorted[i]) / span;
      return ranks[i] + t * (ranks[i + 1] - ranks[i]);
    }
  }

  return 100;
}

const GITHUB_TOTAL_STARS_DISTRIBUTION = [0, 3, 15, 80, 750];
const GITHUB_PUBLIC_REPOS_DISTRIBUTION = [0, 2, 5, 12, 42];
const GITHUB_FOLLOWERS_DISTRIBUTION = [0, 1, 3, 11, 72];

export interface UserMetricsPercentiles {
  starsPercentile: number;
  reposPercentile: number;
  followersPercentile: number;
}

export function rankUserMetrics(
  profile: UserProfile,
  repos: RepoSummary[],
): UserMetricsPercentiles {
  const totalStars = repos.reduce((sum, repo) => sum + Math.max(0, repo.stargazers_count), 0);

  return {
    starsPercentile: computePercentile(totalStars, GITHUB_TOTAL_STARS_DISTRIBUTION),
    reposPercentile: computePercentile(profile.public_repos, GITHUB_PUBLIC_REPOS_DISTRIBUTION),
    followersPercentile: computePercentile(profile.followers, GITHUB_FOLLOWERS_DISTRIBUTION),
  };
}

const DIVERSITY_LANGUAGE_POINTS_EACH = 8;
const DIVERSITY_LANGUAGE_POINTS_MAX = 40;
const DIVERSITY_TOPIC_POINTS_EACH = 4;
const DIVERSITY_TOPIC_POINTS_MAX = 20;
const DIVERSITY_DOCUMENTATION_POINTS = 10;
const DIVERSITY_LONG_RUNNING_POINTS = 15;
const DIVERSITY_NOT_MONO_FOCUSED_POINTS = 15;
const DIVERSITY_MONO_FOCUS_THRESHOLD = 0.8;
const MS_PER_YEAR = MS_PER_DAY * 365;

export interface DiversityReport {
  languageCount: number;
  topicCount: number;
  hasDocumentation: boolean;
  hasLongRunningProjects: boolean;
  isMonoFocused: boolean;
  score: number;
  summary: string;
}

function isRepoOlderThanOneYear(createdAt: string, referenceDate = new Date()): boolean {
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) {
    return false;
  }
  return referenceDate.getTime() - created.getTime() >= MS_PER_YEAR;
}

function isPortfolioMonoFocused(repos: RepoSummary[]): boolean {
  if (repos.length === 0) {
    return false;
  }
  const languageCounts = new Map<string, number>();
  for (const repo of repos) {
    if (!repo.language) {
      continue;
    }
    languageCounts.set(repo.language, (languageCounts.get(repo.language) ?? 0) + 1);
  }
  const topLanguageCount =
    languageCounts.size > 0 ? Math.max(...languageCounts.values()) : 0;
  return topLanguageCount / repos.length > DIVERSITY_MONO_FOCUS_THRESHOLD;
}

function buildDiversitySummary(
  metrics: Omit<DiversityReport, "summary" | "score">,
  repoCount: number,
): string {
  if (repoCount === 0) {
    return (
      "No public repositories are available to analyze. " +
      "Publish repos with varied languages, topics, and descriptions to build a diversity profile."
    );
  }

  const varietyLabel =
    metrics.languageCount >= 4
      ? "broad"
      : metrics.languageCount >= 2
        ? "moderate"
        : "narrow";

  const firstSentence = metrics.isMonoFocused
    ? `Your ${repoCount} public ${repoCount === 1 ? "repository" : "repositories"} lean heavily toward one primary language, giving the portfolio a focused specialty.`
    : `Across ${repoCount} public ${repoCount === 1 ? "repository" : "repositories"}, you show ${varietyLabel} variety with ${metrics.languageCount} languages and ${metrics.topicCount} distinct topics.`;

  if (metrics.hasDocumentation && metrics.hasLongRunningProjects && !metrics.isMonoFocused) {
    return `${firstSentence} Documented repos and long-running projects reinforce a mature, well-rounded open-source footprint.`;
  }
  if (!metrics.hasDocumentation && !metrics.hasLongRunningProjects) {
    return `${firstSentence} Adding descriptions and sustaining older projects would strengthen depth and discoverability.`;
  }
  if (!metrics.hasDocumentation) {
    return `${firstSentence} Several repos lack descriptions. Adding them would make the portfolio easier to explore.`;
  }
  if (!metrics.hasLongRunningProjects) {
    return `${firstSentence} Most projects appear relatively new; maintaining repos beyond a year signals long-term commitment.`;
  }
  if (metrics.isMonoFocused) {
    return `${firstSentence} Branching into additional languages or topic areas would raise diversity further.`;
  }
  return `${firstSentence} Keep documenting and evolving long-lived repos to stay balanced.`;
}

/** Scores repository portfolio diversity (0–100) with a short narrative summary. */
export function repoDiversityScore(repos: RepoSummary[]): DiversityReport {
  const languageCount = new Set(
    repos.map((repo) => repo.language).filter((language): language is string => Boolean(language)),
  ).size;

  const topicCount = new Set(
    repos.flatMap((repo) => repo.topics).filter((topic) => topic.trim().length > 0),
  ).size;

  const hasDocumentation = repos.some(
    (repo) => typeof repo.description === "string" && repo.description.trim().length > 0,
  );

  const hasLongRunningProjects = repos.some((repo) => isRepoOlderThanOneYear(repo.created_at));
  const isMonoFocused = isPortfolioMonoFocused(repos);

  const score = Math.min(
    100,
    Math.min(languageCount * DIVERSITY_LANGUAGE_POINTS_EACH, DIVERSITY_LANGUAGE_POINTS_MAX) +
      Math.min(topicCount * DIVERSITY_TOPIC_POINTS_EACH, DIVERSITY_TOPIC_POINTS_MAX) +
      (hasDocumentation ? DIVERSITY_DOCUMENTATION_POINTS : 0) +
      (hasLongRunningProjects ? DIVERSITY_LONG_RUNNING_POINTS : 0) +
      (isMonoFocused ? 0 : DIVERSITY_NOT_MONO_FOCUSED_POINTS),
  );

  const metrics = {
    languageCount,
    topicCount,
    hasDocumentation,
    hasLongRunningProjects,
    isMonoFocused,
  };

  return {
    ...metrics,
    score,
    summary: buildDiversitySummary(metrics, repos.length),
  };
}

interface ProfileCompletenessCriterion {
  field: string;
  points: number;
  isComplete: (profile: UserProfile) => boolean;
  tip: string;
}

function hasNonDefaultAvatar(avatarUrl: string): boolean {
  const url = avatarUrl.trim();
  if (!url.startsWith("http")) {
    return false;
  }

  const lower = url.toLowerCase();
  return (
    !lower.includes("identicon") &&
    !/gravatar\.com/i.test(lower) &&
    !lower.includes("github.githubassets.com/images/gravatars")
  );
}

const PROFILE_COMPLETENESS_CRITERIA: ProfileCompletenessCriterion[] = [
  {
    field: "name",
    points: 15,
    isComplete: (profile) => Boolean(profile.name?.trim()),
    tip: "Add your display name so others recognize you on GitHub.",
  },
  {
    field: "bio",
    points: 20,
    isComplete: (profile) => Boolean(profile.bio?.trim()),
    tip: "Write a short bio describing what you build or care about.",
  },
  {
    field: "avatar",
    points: 10,
    isComplete: (profile) => hasNonDefaultAvatar(profile.avatar_url),
    tip: "Upload a custom profile photo instead of the auto-generated identicon.",
  },
  {
    field: "location",
    points: 10,
    isComplete: (profile) => Boolean(profile.location?.trim()),
    tip: "Add your location to help collaborators find peers in your timezone.",
  },
  {
    field: "website",
    points: 15,
    isComplete: (profile) => Boolean(profile.blog?.trim()),
    tip: "Link your portfolio, blog, or project site in the website field.",
  },
  {
    field: "company",
    points: 10,
    isComplete: (profile) => Boolean(profile.company?.trim()),
    tip: "List your company or organization to add professional context.",
  },
  {
    field: "twitter_username",
    points: 10,
    isComplete: (profile) => Boolean(profile.twitter_username?.trim()),
    tip: "Connect an X (Twitter) username if you share updates there.",
  },
  {
    field: "public_repos",
    points: 10,
    isComplete: (profile) => profile.public_repos >= 5,
    tip: "Publish at least five public repositories to showcase your work.",
  },
];

/** Scores how complete a public GitHub profile is (0–100) with missing fields and tips. */
export function profileCompletenessScore(profile: UserProfile): CompletenessResult {
  let score = 0;
  const missing: string[] = [];
  const tips: string[] = [];

  for (const criterion of PROFILE_COMPLETENESS_CRITERIA) {
    if (criterion.isComplete(profile)) {
      score += criterion.points;
    } else {
      missing.push(criterion.field);
      tips.push(criterion.tip);
    }
  }

  return {
    score: Math.min(100, score),
    missing,
    tips,
  };
}

const HOURS_PER_DAY = 24;
const PEAK_ACTIVITY_WINDOW_HOURS = 4;

export type PeakActivityPeriod = "morning" | "afternoon" | "evening" | "night";

export interface PeakPeriod {
  peakHour: number;
  peakHourLabel: string;
  period: PeakActivityPeriod;
  sessionWindow: string;
  description: string;
}

function formatHourShort(hour: number): string {
  const normalized = ((hour % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY;
  const suffix = normalized >= 12 ? "pm" : "am";
  const hour12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${hour12}${suffix}`;
}

function formatPeakHourLabel(hour: number): string {
  const normalized = ((hour % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY;
  const suffix = normalized >= 12 ? "PM" : "AM";
  const hour12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${hour12}:00 ${suffix}`;
}

function classifyPeakPeriod(hour: number): PeakActivityPeriod {
  const normalized = ((hour % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY;
  if (normalized >= 5 && normalized < 12) return "morning";
  if (normalized >= 12 && normalized < 17) return "afternoon";
  if (normalized >= 17 && normalized < 21) return "evening";
  return "night";
}

/** Finds the busiest 4-hour UTC window in hourly commit counts. */
export function detectPeakActivityPeriod(hourData: number[]): PeakPeriod {
  const hours = Array.from({ length: HOURS_PER_DAY }, (_, hour) => {
    const val = hourData[hour];
    return typeof val === "number" && Number.isFinite(val) ? Math.max(0, val) : 0;
  });

  let windowStart = 0;
  let bestTotal = -1;

  for (let start = 0; start < HOURS_PER_DAY; start += 1) {
    let total = 0;
    for (let offset = 0; offset < PEAK_ACTIVITY_WINDOW_HOURS; offset += 1) {
      total += hours[(start + offset) % HOURS_PER_DAY];
    }
    if (total > bestTotal) {
      bestTotal = total;
      windowStart = start;
    }
  }

  const peakHour =
    Math.round(windowStart + (PEAK_ACTIVITY_WINDOW_HOURS - 1) / 2) % HOURS_PER_DAY;
  const period = classifyPeakPeriod(peakHour);
  const endHour = (windowStart + PEAK_ACTIVITY_WINDOW_HOURS) % HOURS_PER_DAY;

  return {
    peakHour,
    peakHourLabel: formatPeakHourLabel(peakHour),
    period,
    sessionWindow: `${formatHourShort(windowStart)}–${formatHourShort(endHour)}`,
    description: `${period.charAt(0).toUpperCase() + period.slice(1)} coder`,
  };
}

export type CollabStyleType = "lone-wolf" | "collaborator" | "maintainer" | "explorer";

export interface CollabStyleMetrics {
  prCount: number;
  issueCount: number;
  directPushCount: number;
  forkCount: number;
}

export interface CollabStyle {
  style: CollabStyleType;
  description: string;
  metrics: CollabStyleMetrics;
}

/** Infers collaboration style from public GitHub event type mix. */
export function detectCollaborationStyle(events: GitHubEvent[]): CollabStyle {
  let prCount = 0;
  let issueCount = 0;
  let pushCount = 0;
  let forkCount = 0;

  for (const event of events) {
    switch (event.type) {
      case "PullRequestEvent":
        prCount += 1;
        break;
      case "IssuesEvent":
        issueCount += 1;
        break;
      case "PushEvent":
        pushCount += 1;
        break;
      case "ForkEvent":
        forkCount += 1;
        break;
      default:
        break;
    }
  }

  const directPushCount = Math.max(0, pushCount - Math.min(pushCount, prCount));
  const metrics: CollabStyleMetrics = { prCount, issueCount, directPushCount, forkCount };
  const total = prCount + issueCount + directPushCount + forkCount;

  let style: CollabStyleType = "lone-wolf";
  if (total > 0) {
    const directPushRatio = pushCount > 0 ? directPushCount / pushCount : 0;
    const collabCount = prCount + issueCount;
    const isExplorer =
      forkCount > 0 &&
      (forkCount >= prCount || forkCount >= issueCount) &&
      forkCount / total >= 0.15;
    const isMaintainer =
      (prCount >= 2 && issueCount >= 1) || (prCount >= 1 && issueCount >= 2) || prCount >= 3;
    const isCollaborator = prCount >= 1 || issueCount >= 2;
    const isLoneWolf =
      directPushCount >= collabCount &&
      (directPushRatio >= 0.6 || (prCount === 0 && issueCount === 0 && directPushCount > 0));

    if (isExplorer && forkCount >= collabCount) {
      style = "explorer";
    } else if (isMaintainer) {
      style = "maintainer";
    } else if (isCollaborator && !isLoneWolf) {
      style = "collaborator";
    } else if (isLoneWolf || isExplorer) {
      style = isExplorer ? "explorer" : "lone-wolf";
    } else {
      style = "collaborator";
    }
  }

  const descriptionByStyle: Record<CollabStyleType, string> = {
    maintainer: `PR- and issue-heavy activity (${prCount} PRs, ${issueCount} issue events), indicating review-driven workflows and active triage.`,
    collaborator: `Balanced mix of pushes (${directPushCount}) and review signals (${prCount} PRs, ${issueCount} issues) across shared workflows.`,
    explorer: `Notable fork activity (${forkCount} forks) alongside ${directPushCount} pushes and ${prCount} PRs, showing curiosity for upstream projects.`,
    "lone-wolf": `Mostly direct pushes (${directPushCount} pushes vs. ${prCount} PRs and ${issueCount} issues), typical of solo projects and rapid iteration.`,
  };

  return {
    style,
    description: descriptionByStyle[style],
    metrics,
  };
}

function extractPushActiveDates(events: GitHubEvent[]): Set<string> {
  const dates = new Set<string>();
  for (const event of events) {
    if (event.type !== "PushEvent") continue;
    const eventDate = new Date(event.created_at);
    if (!Number.isNaN(eventDate.getTime())) {
      dates.add(toUTCDateKey(eventDate));
    }
  }
  return dates;
}

function calculateCurrentStreak(activeDays: Set<string>, referenceDate: Date): number {
  const today = startOfUTCDay(referenceDate);
  const todayKey = toUTCDateKey(today);

  let cursor = new Date(today);
  if (!activeDays.has(todayKey)) {
    const yesterday = new Date(today);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    if (!activeDays.has(toUTCDateKey(yesterday))) {
      return 0;
    }
    cursor = yesterday;
  }

  let streak = 0;
  while (activeDays.has(toUTCDateKey(cursor))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

function calculateLongestStreak(activeDays: Set<string>, windowStart: Date, windowEnd: Date): number {
  let longest = 0;
  let running = 0;
  const cursor = new Date(windowStart);

  while (cursor <= windowEnd) {
    if (activeDays.has(toUTCDateKey(cursor))) {
      running += 1;
      longest = Math.max(longest, running);
    } else {
      running = 0;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return longest;
}

/** Derives contribution streak metrics from active UTC date keys. */
export function calculateStreaksFromActiveDays(
  activeDays: Set<string>,
  referenceDate = new Date(),
): StreakData {
  const end = startOfUTCDay(referenceDate);
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - (STREAK_WINDOW_DAYS - 1));
  const startKey = toUTCDateKey(start);
  const endKey = toUTCDateKey(end);

  const activeDaysInWindow = new Set<string>();
  for (const dayKey of activeDays) {
    if (dayKey >= startKey && dayKey <= endKey) {
      activeDaysInWindow.add(dayKey);
    }
  }

  const sortedDescending = [...activeDays].sort().reverse();

  return {
    current: calculateCurrentStreak(activeDays, referenceDate),
    longest: calculateLongestStreak(activeDaysInWindow, start, end),
    totalActiveDays: activeDaysInWindow.size,
    lastActive: sortedDescending[0] ?? "",
    timeline: buildStreakTimeline(activeDays, referenceDate),
  };
}

/** Derives push streak metrics from public GitHub events. */
export function calculateStreaks(events: GitHubEvent[], referenceDate = new Date()): StreakData {
  return calculateStreaksFromActiveDays(extractPushActiveDates(events), referenceDate);
}

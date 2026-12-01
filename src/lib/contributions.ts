import type { HeatmapCell, HeatmapLevel } from "@/types/github";
import { fetchGitHub, getGitHubRateLimitResetAt } from "@/lib/github-fetch";
import { fetchGitHubGraphQL, GitHubGraphQLError } from "@/lib/github-graphql";
import { isGitHubRateLimitResponse } from "@/lib/rate-limit-env";

const CONTRIBUTION_LEVEL_MAP: Record<string, HeatmapLevel> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const MAX_CONTRIBUTION_YEARS = 15;

export type ContributionDay = {
  date: string;
  contributionCount: number;
  contributionLevel: HeatmapLevel;
};

export type ContributionCalendar = {
  totalContributions: number;
  weeks: Array<{ contributionDays: ContributionDay[] }>;
};

export type ContributionsYearData = {
  year: number;
  totalContributions: number;
  heatmap: HeatmapCell[][];
  activeDates: string[];
};

export type RollingYearCalendar = {
  totalContributions: number;
  heatmap: HeatmapCell[][];
};

export type ContributionsPayload = {
  years: number[];
  totalsByYear: Record<number, number>;
  heatmapByYear: Record<number, HeatmapCell[][]>;
  /** Default github.com profile view — contributions in the last year. */
  rollingYear: RollingYearCalendar;
  activeDates: string[];
  source: "github_graphql";
};

type GraphQLContributionDay = {
  contributionCount: number;
  date: string;
  contributionLevel: string;
};

type GraphQLContributionCalendar = {
  totalContributions: number;
  weeks: Array<{
    contributionDays: GraphQLContributionDay[];
  }>;
};

type GraphQLContributionsCollection = {
  contributionCalendar: GraphQLContributionCalendar;
};

type BatchedUserContributionsQuery = {
  user: ({
    rolling?: GraphQLContributionsCollection;
  } & Record<string, GraphQLContributionsCollection | undefined>) | null;
};

const CONTRIBUTION_CALENDAR_FRAGMENT = `
  fragment ContributionCalendarFields on ContributionCalendar {
    totalContributions
    weeks {
      contributionDays {
        contributionCount
        date
        contributionLevel
      }
    }
  }
`;

function yearAlias(year: number): string {
  return `y_${year}`;
}

function buildBatchedContributionsRequest(
  login: string,
  years: number[],
): { query: string; variables: Record<string, unknown> } {
  const variableDecls = ["$login: String!"];
  const variables: Record<string, unknown> = { login };
  const yearFields: string[] = [];

  for (const year of years) {
    const fromKey = `from_${year}`;
    const toKey = `to_${year}`;
    const { from, to } = yearDateRange(year);
    variableDecls.push(`$${fromKey}: DateTime!`, `$${toKey}: DateTime!`);
    variables[fromKey] = from;
    variables[toKey] = to;
    yearFields.push(`
      ${yearAlias(year)}: contributionsCollection(from: $${fromKey}, to: $${toKey}) {
        contributionCalendar {
          ...ContributionCalendarFields
        }
      }`);
  }

  const query = `
    ${CONTRIBUTION_CALENDAR_FRAGMENT}
    query UserContributionsBatch(${variableDecls.join(", ")}) {
      user(login: $login) {
        rolling: contributionsCollection {
          contributionCalendar {
            ...ContributionCalendarFields
          }
        }${yearFields.join("")}
      }
    }
  `;

  return { query, variables };
}

function contributionLevelFromGraphQL(level: string): HeatmapLevel {
  return CONTRIBUTION_LEVEL_MAP[level] ?? 0;
}

/** Converts GitHub's week columns into the app's day-row × week-column grid. */
export function buildHeatmapFromContributionCalendar(
  calendar: GraphQLContributionCalendar,
): HeatmapCell[][] {
  const grid: HeatmapCell[][] = Array.from({ length: 7 }, () => []);

  for (let weekIndex = 0; weekIndex < calendar.weeks.length; weekIndex += 1) {
    const week = calendar.weeks[weekIndex];

    for (let dayIndex = 0; dayIndex < week.contributionDays.length; dayIndex += 1) {
      const day = week.contributionDays[dayIndex];
      if (!grid[dayIndex]) {
        grid[dayIndex] = [];
      }

      grid[dayIndex][weekIndex] = {
        date: day.date,
        count: day.contributionCount,
        level: contributionLevelFromGraphQL(day.contributionLevel),
      };
    }
  }

  return grid;
}

function yearDateRange(year: number): { from: string; to: string } {
  return {
    from: `${year}-01-01T00:00:00Z`,
    to: `${year}-12-31T23:59:59Z`,
  };
}

function getContributionYears(createdAt: string, currentYear = new Date().getUTCFullYear()): number[] {
  const createdYear = new Date(createdAt).getUTCFullYear();
  const startYear = Number.isFinite(createdYear) ? createdYear : currentYear;
  const years: number[] = [];

  for (let year = currentYear; year >= startYear && years.length < MAX_CONTRIBUTION_YEARS; year -= 1) {
    years.push(year);
  }

  return years;
}

function collectActiveDates(calendar: GraphQLContributionCalendar): string[] {
  const activeDates: string[] = [];

  for (const week of calendar.weeks) {
    for (const day of week.contributionDays) {
      if (day.contributionCount > 0) {
        activeDates.push(day.date);
      }
    }
  }

  return activeDates;
}

/** Fetches official GitHub contribution calendars for each year since account creation. */
export async function fetchGitHubContributions(
  login: string,
  createdAt?: string,
): Promise<ContributionsPayload | null> {
  const accountCreatedAt = createdAt ?? new Date().toISOString();
  const years = getContributionYears(accountCreatedAt);
  const { query, variables } = buildBatchedContributionsRequest(login, years);
  const data = await fetchGitHubGraphQL<BatchedUserContributionsQuery>(query, variables);

  if (!data.user) {
    return null;
  }

  const rollingCalendar = data.user.rolling?.contributionCalendar;
  const rollingYear: RollingYearCalendar | null = rollingCalendar
    ? {
        totalContributions: rollingCalendar.totalContributions,
        heatmap: buildHeatmapFromContributionCalendar(rollingCalendar),
      }
    : null;

  const validYears: ContributionsYearData[] = [];
  for (const year of years) {
    const calendar = data.user[yearAlias(year)]?.contributionCalendar;
    if (!calendar) {
      continue;
    }

    validYears.push({
      year,
      totalContributions: calendar.totalContributions,
      heatmap: buildHeatmapFromContributionCalendar(calendar),
      activeDates: collectActiveDates(calendar),
    });
  }

  if (!rollingYear && validYears.length === 0) {
    return null;
  }

  const heatmapByYear: Record<number, HeatmapCell[][]> = {};
  const totalsByYear: Record<number, number> = {};
  const activeDateSet = new Set<string>();

  for (const yearData of validYears) {
    heatmapByYear[yearData.year] = yearData.heatmap;
    totalsByYear[yearData.year] = yearData.totalContributions;
    for (const date of yearData.activeDates) {
      activeDateSet.add(date);
    }
  }

  const fallbackRolling: RollingYearCalendar | null =
    rollingYear ??
    (validYears[0]
      ? {
          totalContributions: validYears[0].totalContributions,
          heatmap: validYears[0].heatmap,
        }
      : null);

  if (!fallbackRolling) {
    return null;
  }

  return {
    years: validYears.map((entry) => entry.year),
    totalsByYear,
    heatmapByYear,
    rollingYear: fallbackRolling,
    activeDates: [...activeDateSet].sort(),
    source: "github_graphql",
  };
}

/** Resolves a user's `created_at` (using cached value when available) and fetches their batched GraphQL contribution calendar. */
export async function fetchUserContributions(
  username: string,
  options?: { onUserNotFound?: () => never; createdAt?: string },
): Promise<ContributionsPayload> {
  let createdAt = options?.createdAt;

  if (!createdAt) {
    const userResponse = await fetchGitHub(`/users/${encodeURIComponent(username)}`);

    if (userResponse.status === 404 && options?.onUserNotFound) {
      options.onUserNotFound();
    }

    if (!userResponse.ok) {
      const errorBody = await userResponse.text();
      if (isGitHubRateLimitResponse(userResponse)) {
        throw new GitHubGraphQLError(
          `GitHub API request failed (${userResponse.status}): ${errorBody}`,
          userResponse.status,
          getGitHubRateLimitResetAt(userResponse),
        );
      }
      throw new Error(`GitHub API request failed (${userResponse.status}): ${errorBody}`);
    }

    const user = (await userResponse.json()) as { created_at: string };
    createdAt = user.created_at;
  }

  const contributions = await fetchGitHubContributions(username, createdAt);

  if (!contributions) {
    throw new Error("Unable to load GitHub contribution calendar");
  }

  return contributions;
}

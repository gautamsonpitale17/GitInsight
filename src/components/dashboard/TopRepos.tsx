"use client";

import { useMemo, useState } from "react";
import FolderGit2 from "lucide-react/dist/esm/icons/folder-git-2.mjs";
import GitFork from "lucide-react/dist/esm/icons/git-fork.mjs";
import Star from "lucide-react/dist/esm/icons/star.mjs";
import type { RepoChartMetric, RepoChartPoint } from "@/components/charts/RepoComparisonChart";
import { LazyRepoComparisonChart } from "@/components/dashboard/chart-components";
import { Card } from "@/components/ui/Card";
import { ChartEmptyState } from "@/components/ui/ChartEmptyState";
import { scoreRepo } from "@/lib/analytics-metrics";
import { getLanguageColor } from "@/lib/constants";
import { MS_PER_DAY } from "@/lib/date-utils";
import { EMPTY_COPY, formatCount, formatStarCount, formatUpdatedAgo } from "@/lib/format";
import { REPO_GRID_COUNT } from "@/lib/skeleton-dimensions";
import { cn } from "@/lib/utils";
import type { RepoSummary } from "@/types/github";

type TopReposProps = {
  repos: RepoSummary[];
  referenceTimestamp?: number;
};

type RepoSortKey = "ranked" | "stars" | "forks" | "updated";

const SORT_OPTIONS: ReadonlyArray<{ id: RepoSortKey; label: string }> = [
  { id: "ranked", label: "Top ranked" },
  { id: "stars", label: "Most stars" },
  { id: "forks", label: "Most forks" },
  { id: "updated", label: "Recently updated" },
];

const FRESHNESS_BUCKETS = [
  { id: "active", label: "<30d", hint: "Updated within 30 days" },
  { id: "recent", label: "30–90d", hint: "Updated 30 to 90 days ago" },
  { id: "warm", label: "90–180d", hint: "Updated 90 to 180 days ago" },
  { id: "older", label: "180d+", hint: "Updated over 180 days ago" },
] as const;

function shortenRepoName(name: string): string {
  return name.length > 13 ? `${name.slice(0, 12)}…` : name;
}

function formatForkRatio(stars: number, forks: number): string {
  if (stars <= 0) {
    return forks > 0 ? "N/A" : "0%";
  }
  const pct = (forks / stars) * 100;
  return pct >= 10 ? `${Math.round(pct)}%` : `${pct.toFixed(1)}%`;
}

export function TopRepos({ repos, referenceTimestamp }: TopReposProps) {
  const [sortBy, setSortBy] = useState<RepoSortKey>("ranked");
  const [selectedLang, setSelectedLang] = useState<string>("all");
  const [chartMetric, setChartMetric] = useState<RepoChartMetric>("traction");

  const referenceDate = useMemo(() => {
    if (referenceTimestamp !== undefined) {
      return new Date(referenceTimestamp);
    }
    let maxMs = 0;
    for (const repo of repos) {
      const ms = new Date(repo.updated_at).getTime();
      if (!Number.isNaN(ms) && ms > maxMs) {
        maxMs = ms;
      }
    }
    return new Date(maxMs);
  }, [referenceTimestamp, repos]);

  const languages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const repo of repos) {
      if (repo.language) {
        counts.set(repo.language, (counts.get(repo.language) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name]) => name);
  }, [repos]);

  const filteredAll = useMemo(() => {
    const filtered =
      selectedLang === "all"
        ? repos
        : repos.filter((repo) => repo.language === selectedLang);

    const sorted = filtered.slice();
    if (sortBy === "stars") {
      sorted.sort((a, b) => b.stargazers_count - a.stargazers_count);
    } else if (sortBy === "forks") {
      sorted.sort((a, b) => b.forks_count - a.forks_count);
    } else if (sortBy === "updated") {
      sorted.sort(
        (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
      );
    }
    return sorted;
  }, [repos, selectedLang, sortBy]);

  const displayedRepos = useMemo(
    () => filteredAll.slice(0, Math.max(REPO_GRID_COUNT, 9)),
    [filteredAll],
  );

  const analytics = useMemo(() => {
    const totalStars = filteredAll.reduce((sum, repo) => sum + repo.stargazers_count, 0);
    const totalForks = filteredAll.reduce((sum, repo) => sum + repo.forks_count, 0);
    const refMs = referenceDate.getTime();

    let scoreSum = 0;
    let active90Count = 0;
    let topStars = 0;
    const freshnessCounts = { active: 0, recent: 0, warm: 0, older: 0 };

    for (const repo of filteredAll) {
      scoreSum += scoreRepo(repo, referenceDate);
      if (repo.stargazers_count > topStars) {
        topStars = repo.stargazers_count;
      }
      const updatedMs = new Date(repo.updated_at).getTime();
      const ageDays = Number.isNaN(updatedMs)
        ? Number.POSITIVE_INFINITY
        : Math.max(0, Math.floor((refMs - updatedMs) / MS_PER_DAY));

      if (ageDays < 90) {
        active90Count += 1;
      }
      if (ageDays < 30) {
        freshnessCounts.active += 1;
      } else if (ageDays < 90) {
        freshnessCounts.recent += 1;
      } else if (ageDays < 180) {
        freshnessCounts.warm += 1;
      } else {
        freshnessCounts.older += 1;
      }
    }

    const avgImpact =
      filteredAll.length > 0 ? Math.round(scoreSum / filteredAll.length) : 0;
    const maxFreshnessCount = Math.max(
      1,
      freshnessCounts.active,
      freshnessCounts.recent,
      freshnessCounts.warm,
      freshnessCounts.older,
    );
    const topStarShare =
      totalStars > 0 ? Math.round((topStars / totalStars) * 100) : 0;

    return {
      totalStars,
      totalForks,
      avgImpact,
      active90Count,
      freshnessCounts,
      maxFreshnessCount,
      topStarShare,
      forkRatio: formatForkRatio(totalStars, totalForks),
    };
  }, [filteredAll, referenceDate]);

  const chartData = useMemo<RepoChartPoint[]>(() => {
    return displayedRepos.slice(0, 8).map((repo) => ({
      name: repo.name,
      shortName: shortenRepoName(repo.name),
      stars: repo.stargazers_count,
      forks: repo.forks_count,
      score: Math.round(scoreRepo(repo, referenceDate)),
      language: repo.language,
      languageColor: repo.language
        ? getLanguageColor(repo.language)
        : "var(--color-language-fallback)",
      updatedAgo: formatUpdatedAgo(repo.updated_at),
      forkRatio: formatForkRatio(repo.stargazers_count, repo.forks_count),
      htmlUrl: repo.html_url,
    }));
  }, [displayedRepos, referenceDate]);

  if (repos.length === 0) {
    return (
      <ChartEmptyState
        icon={<FolderGit2 strokeWidth={1.5} />}
        message={EMPTY_COPY.topRepos}
      />
    );
  }

  return (
    <div className="top-repos w-full min-w-0 space-y-5" data-testid="top-repos-grid">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter repositories by language"
        >
          <button
            type="button"
            onClick={() => setSelectedLang("all")}
            className={cn(
              "gh-btn rounded-full px-3 py-1 text-xs font-medium",
              selectedLang === "all"
                ? "bg-[#0071e3] font-semibold text-white"
                : "border border-[var(--color-border-default)] bg-gh-gray-0 text-gh-gray-6 hover:bg-[var(--color-canvas-subtle-active)]",
            )}
          >
            All ({repos.length})
          </button>
          {languages.map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setSelectedLang(lang === selectedLang ? "all" : lang)}
              className={cn(
                "gh-btn inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium",
                selectedLang === lang
                  ? "bg-[#0071e3] font-semibold text-white"
                  : "border border-[var(--color-border-default)] bg-gh-gray-0 text-gh-gray-6 hover:bg-[var(--color-canvas-subtle-active)]",
              )}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: getLanguageColor(lang) }}
                aria-hidden
              />
              {lang}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-gh-gray-5">
          <span>Sort</span>
          <select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as RepoSortKey)}
            className="rounded-full border border-[var(--color-border-default)] bg-gh-gray-0 px-3 py-1 text-xs font-medium text-gh-gray-7"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {filteredAll.length > 0 ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card padding="sm" noBorder className="bg-gh-gray-0">
              <p className="text-xs font-medium text-gh-gray-5">Total Stars</p>
              <p className="gh-stat-number mt-1 text-xl font-semibold tracking-tight text-gh-gray-7">
                {formatStarCount(analytics.totalStars)}
              </p>
            </Card>
            <Card padding="sm" noBorder className="bg-gh-gray-0">
              <p className="text-xs font-medium text-gh-gray-5">Total Forks</p>
              <p className="gh-stat-number mt-1 text-xl font-semibold tracking-tight text-gh-gray-7">
                {formatCount(analytics.totalForks)}
              </p>
            </Card>
            <Card padding="sm" noBorder className="bg-gh-gray-0">
              <p className="text-xs font-medium text-gh-gray-5">Avg Impact</p>
              <p className="gh-stat-number mt-1 text-xl font-semibold tracking-tight text-gh-gray-7">
                {analytics.avgImpact}
                <span className="text-xs font-normal text-gh-gray-5">/100</span>
              </p>
            </Card>
            <Card padding="sm" noBorder className="bg-gh-gray-0">
              <p className="text-xs font-medium text-gh-gray-5">Active (&lt;90d)</p>
              <p className="gh-stat-number mt-1 text-xl font-semibold tracking-tight text-gh-gray-7">
                {analytics.active90Count}
                <span className="text-xs font-normal text-gh-gray-5">/{filteredAll.length}</span>
              </p>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card padding="md" className="min-w-0 space-y-3 bg-gh-gray-0 lg:col-span-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-gh-gray-7">
                    Traction &amp; Impact
                  </h3>
                  <p className="text-xs text-gh-gray-5">
                    Top {chartData.length} repositories · click any bar to open
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {chartMetric === "traction" ? (
                    <div className="hidden items-center gap-2.5 text-[11px] text-gh-gray-5 sm:flex">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-[#30d158]" aria-hidden />
                        Stars
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-[#2997ff]" aria-hidden />
                        Forks
                      </span>
                    </div>
                  ) : null}

                  <div
                    className="inline-flex rounded-full border border-[var(--color-border-default)] bg-gh-surface p-0.5"
                    role="group"
                    aria-label="Repository chart metric"
                  >
                    <button
                      type="button"
                      onClick={() => setChartMetric("traction")}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors",
                        chartMetric === "traction"
                          ? "bg-[#0071e3] text-white"
                          : "text-gh-gray-5 hover:text-gh-gray-7",
                      )}
                    >
                      Stars &amp; Forks
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartMetric("score")}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors",
                        chartMetric === "score"
                          ? "bg-[#0071e3] text-white"
                          : "text-gh-gray-5 hover:text-gh-gray-7",
                      )}
                    >
                      Impact Score
                    </button>
                  </div>
                </div>
              </div>

              <LazyRepoComparisonChart data={chartData} metric={chartMetric} />
            </Card>

            <Card padding="md" className="flex min-w-0 flex-col justify-between gap-4 bg-gh-gray-0 lg:col-span-2">
              <div>
                <h3 className="text-sm font-semibold text-gh-gray-7">
                  Maintenance Freshness
                </h3>
                <p className="text-xs text-gh-gray-5">
                  Recency across {filteredAll.length} repositories
                </p>
              </div>

              <div
                className="grid grid-cols-4 items-end gap-2.5"
                role="img"
                aria-label="Repository update freshness distribution"
              >
                {FRESHNESS_BUCKETS.map((bucket) => {
                  const count = analytics.freshnessCounts[bucket.id];
                  const barHeight =
                    count > 0
                      ? Math.max(
                          14,
                          Math.round((count / analytics.maxFreshnessCount) * 100),
                        )
                      : 0;
                  const fillGradient =
                    bucket.id === "active"
                      ? "linear-gradient(180deg, #30d158 0%, rgba(48, 209, 88, 0.45) 100%)"
                      : bucket.id === "recent"
                        ? "linear-gradient(180deg, #2997ff 0%, rgba(41, 151, 255, 0.4) 100%)"
                        : bucket.id === "warm"
                          ? "linear-gradient(180deg, #ff9f0a 0%, rgba(255, 159, 10, 0.4) 100%)"
                          : "linear-gradient(180deg, #8e8e93 0%, rgba(142, 142, 147, 0.35) 100%)";

                  return (
                    <div
                      key={bucket.id}
                      className="flex min-w-0 flex-col items-center gap-1.5"
                      title={`${bucket.hint}: ${count} ${count === 1 ? "repository" : "repositories"}`}
                    >
                      <span className="gh-stat-number text-xs font-semibold text-gh-gray-7">
                        {count}
                      </span>
                      <div className="flex h-28 w-full items-end overflow-hidden rounded-lg border border-[var(--color-border-default)] bg-gh-surface p-1">
                        {barHeight > 0 ? (
                          <div
                            className="w-full rounded-md transition-[height] duration-500 [transition-timing-function:cubic-bezier(0.25,1,0.5,1)]"
                            style={{
                              height: `${barHeight}%`,
                              background: fillGradient,
                            }}
                          />
                        ) : null}
                      </div>
                      <span className="text-[11px] font-medium text-gh-gray-5">
                        {bucket.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-3 border-t border-[var(--color-border-default)] pt-3 text-xs">
                <div>
                  <p className="text-gh-gray-5">Fork / Star Ratio</p>
                  <p className="gh-stat-number mt-0.5 text-sm font-semibold text-gh-gray-7">
                    {analytics.forkRatio}
                  </p>
                </div>
                <div>
                  <p className="text-gh-gray-5">Top Repo Share</p>
                  <p className="gh-stat-number mt-0.5 text-sm font-semibold text-gh-gray-7">
                    {analytics.topStarShare}% of stars
                  </p>
                </div>
              </div>
            </Card>
          </div>

          <Card padding="none" className="overflow-hidden bg-gh-gray-0">
            <div className="hidden grid-cols-[2.25rem_minmax(0,1fr)_5rem_4.5rem_4.75rem_4.5rem_5.5rem] items-center gap-3 border-b border-[var(--color-border-default)] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-gh-gray-5 sm:grid">
              <span>#</span>
              <span>Repository</span>
              <span className="text-right">Stars</span>
              <span className="text-right">Forks</span>
              <span className="text-right">Fork %</span>
              <span className="text-right">Impact</span>
              <span className="text-right">Updated</span>
            </div>

            <ul className="divide-y divide-[var(--color-border-default)]" role="list">
              {displayedRepos.map((repo, index) => {
                const score = Math.round(scoreRepo(repo, referenceDate));
                const forkRatio = formatForkRatio(repo.stargazers_count, repo.forks_count);

                return (
                  <li key={repo.html_url} role="listitem">
                    <a
                      href={repo.html_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 text-inherit no-underline transition-colors hover:bg-[var(--color-canvas-subtle-active)] sm:grid-cols-[2.25rem_minmax(0,1fr)_5rem_4.5rem_4.75rem_4.5rem_5.5rem]"
                    >
                      <span className="gh-stat-number hidden text-xs font-medium text-gh-gray-4 sm:inline">
                        {String(index + 1).padStart(2, "0")}
                      </span>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-gh-gray-7">
                            {repo.name}
                          </span>
                          {repo.language ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--color-border-default)] px-2 py-0.5 text-[11px] text-gh-gray-5">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: getLanguageColor(repo.language) }}
                                aria-hidden
                              />
                              {repo.language}
                            </span>
                          ) : null}
                        </div>
                        {repo.description ? (
                          <p className="mt-0.5 truncate text-xs text-gh-gray-5">
                            {repo.description}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-3 text-xs sm:hidden">
                        <span className="gh-stat-number inline-flex items-center gap-1 font-semibold text-gh-gray-7">
                          <Star className="h-3.5 w-3.5 text-amber-500" aria-hidden />
                          {formatStarCount(repo.stargazers_count)}
                        </span>
                        <span className="gh-stat-number inline-flex items-center gap-1 text-gh-gray-6">
                          <GitFork className="h-3.5 w-3.5 text-gh-gray-4" aria-hidden />
                          {formatCount(repo.forks_count)}
                        </span>
                        <span className="gh-stat-number rounded-md bg-gh-surface px-1.5 py-0.5 font-semibold text-gh-green-text">
                          {score}
                        </span>
                      </div>

                      <span className="gh-stat-number hidden items-center justify-end gap-1 text-xs font-semibold text-gh-gray-7 sm:inline-flex">
                        <Star className="h-3.5 w-3.5 text-amber-500" aria-hidden />
                        {formatStarCount(repo.stargazers_count)}
                      </span>

                      <span className="gh-stat-number hidden items-center justify-end gap-1 text-xs font-medium text-gh-gray-6 sm:inline-flex">
                        <GitFork className="h-3.5 w-3.5 text-gh-gray-4" aria-hidden />
                        {formatCount(repo.forks_count)}
                      </span>

                      <span className="gh-stat-number hidden text-right text-xs text-gh-gray-5 sm:inline">
                        {forkRatio}
                      </span>

                      <span className="gh-stat-number hidden text-right text-xs font-semibold text-gh-green-text sm:inline">
                        {score}/100
                      </span>

                      <span className="hidden text-right text-xs text-gh-gray-5 sm:inline">
                        {formatUpdatedAgo(repo.updated_at)}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </Card>
        </>
      ) : (
        <ChartEmptyState
          icon={<FolderGit2 strokeWidth={1.5} />}
          message={`No ${selectedLang} repositories found in top fetched repos.`}
        />
      )}
    </div>
  );
}

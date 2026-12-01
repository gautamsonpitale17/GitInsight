import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCommitFrequency,
  calculateStreaksFromActiveDays,
  computePercentile,
  detectCollaborationStyle,
  detectPeakActivityPeriod,
  profileCompletenessScore,
  rankRepos,
  repoDiversityScore,
  scoreRepo,
} from "@/lib/analytics-metrics";
import { computeConsistencyScore, getConsistencyGrade } from "@/lib/consistency-score";
import type { GitHubEvent, RepoSummary, UserProfile } from "@/types/github";

const makeRepo = (overrides: Partial<RepoSummary> = {}): RepoSummary => ({
  name: "sample-repo",
  description: "Sample description",
  stargazers_count: 100,
  forks_count: 25,
  language: "TypeScript",
  html_url: "https://github.com/user/sample-repo",
  created_at: "2023-01-01T00:00:00Z",
  updated_at: new Date().toISOString(),
  topics: ["react", "nextjs"],
  ...overrides,
});

const makeProfile = (overrides: Partial<UserProfile> = {}): UserProfile => ({
  login: "octocat",
  name: "The Octocat",
  avatar_url: "https://avatars.githubusercontent.com/u/583231?v=4",
  bio: "Open source builder",
  company: "GitHub",
  location: "San Francisco",
  public_repos: 12,
  public_gists: 2,
  followers: 100,
  following: 10,
  created_at: "2018-01-01T00:00:00Z",
  blog: "https://github.blog",
  twitter_username: "github",
  ...overrides,
});

describe("analytics-metrics", () => {
  it("scores and ranks repositories by stars, forks, and recency", () => {
    const ref = new Date("2026-06-01T00:00:00Z");
    const popular = makeRepo({
      name: "popular",
      stargazers_count: 4000,
      forks_count: 500,
      updated_at: "2026-05-28T00:00:00Z",
    });
    const stale = makeRepo({
      name: "stale",
      stargazers_count: 50,
      forks_count: 2,
      updated_at: "2024-01-01T00:00:00Z",
    });

    assert.ok(scoreRepo(popular, ref) > scoreRepo(stale, ref));
    const ranked = rankRepos([stale, popular]);
    assert.equal(ranked[0]?.name, "popular");
  });

  it("computes percentiles across standard quantile knots", () => {
    const dist = [0, 3, 15, 80, 750];
    assert.equal(computePercentile(15, dist), 50);
    assert.equal(computePercentile(750, dist), 95);
    assert.ok(computePercentile(2000, dist) <= 100);
  });

  it("calculates current streak allowing yesterday when today has no push yet", () => {
    const ref = new Date("2026-06-10T12:00:00Z");
    const activeDays = new Set(["2026-06-07", "2026-06-08", "2026-06-09"]);
    const streaks = calculateStreaksFromActiveDays(activeDays, ref);
    assert.equal(streaks.current, 3);
    assert.equal(streaks.longest, 3);
    assert.equal(streaks.totalActiveDays, 3);
  });

  it("detects peak activity window and collaboration style", () => {
    const hours = Array(24).fill(0);
    hours[21] = 10;
    hours[22] = 15;
    hours[23] = 8;
    hours[0] = 5;
    const peak = detectPeakActivityPeriod(hours);
    assert.equal(peak.period, "night");
    assert.equal(peak.sessionWindow, "9pm–1am");

    const events: GitHubEvent[] = [
      { id: "1", type: "PullRequestEvent", repo: { name: "a/b" }, created_at: "2026-06-01T10:00:00Z" },
      { id: "2", type: "PullRequestEvent", repo: { name: "a/b" }, created_at: "2026-06-02T10:00:00Z" },
      { id: "3", type: "IssuesEvent", repo: { name: "a/b" }, created_at: "2026-06-03T10:00:00Z" },
    ];
    const collab = detectCollaborationStyle(events);
    assert.equal(collab.style, "maintainer");
  });

  it("aggregates commit frequency by weekday and hour", () => {
    const ref = new Date("2026-06-10T12:00:00Z");
    const events: GitHubEvent[] = [
      {
        id: "1",
        type: "PushEvent",
        repo: { name: "octo/repo" },
        created_at: "2026-06-10T15:30:00Z", // Wednesday (3), 15:00 UTC
        payload: { size: 4 },
      },
    ];
    const freq = buildCommitFrequency(events, ref);
    assert.equal(freq.byWeekday[3], 4);
    assert.equal(freq.byHour[15], 4);
    assert.equal(freq.byWeek.length, 52);
  });

  it("scores profile completeness and repo diversity", () => {
    const full = profileCompletenessScore(makeProfile());
    assert.equal(full.score, 100);
    assert.deepEqual(full.missing, []);

    const partial = profileCompletenessScore(makeProfile({ bio: null, blog: "" }));
    assert.ok(partial.score < 100);
    assert.ok(partial.missing.includes("bio"));

    const diversity = repoDiversityScore([
      makeRepo({ language: "TypeScript", topics: ["web", "ui"] }),
      makeRepo({ name: "b", language: "Rust", topics: ["cli"] }),
    ]);
    assert.ok(diversity.score > 40);
    assert.equal(diversity.languageCount, 2);
  });

  it("computes consistency score and letter grade", () => {
    assert.equal(getConsistencyGrade(95), "S");
    assert.equal(getConsistencyGrade(75), "A");
    assert.equal(getConsistencyGrade(30), "D");

    const weekly = Array.from({ length: 26 }, (_, i) => ({
      week: `2026-W${String(i + 1).padStart(2, "0")}`,
      count: 12,
    }));
    const result = computeConsistencyScore(weekly);
    assert.equal(result.grade, "A");
    assert.equal(result.score, 88);
  });
});

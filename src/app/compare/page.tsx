import type { Metadata } from "next";
import Link from "next/link";
import { CompareForm } from "@/components/compare/CompareForm";
import { LanguagesBreakdown } from "@/components/dashboard/LanguagesBreakdown";
import { BentoReveal } from "@/components/ui/BentoReveal";
import { Card } from "@/components/ui/Card";
import { GitHubAvatar } from "@/components/ui/GitHubAvatar";
import {
  getDashboardLanguages,
  getDashboardProfile,
  getDashboardRepos,
  getDashboardStreaks,
} from "@/lib/dashboard-fetch";
import { formatCount, formatStarCount } from "@/lib/format";
import { ghLink } from "@/lib/interactive-classes";

export const metadata: Metadata = {
  title: "Compare Profiles",
  description: "Side-by-side comparison of two public GitHub developer profiles.",
};

type ComparePageProps = {
  searchParams: Promise<{ u1?: string; u2?: string }>;
};

async function loadProfileSummary(username: string) {
  const [profileRes, reposRes, streaksRes, languagesRes] = await Promise.all([
    getDashboardProfile(username),
    getDashboardRepos(username),
    getDashboardStreaks(username),
    getDashboardLanguages(username),
  ]);

  const totalStars =
    reposRes.repos?.repos.reduce((sum, repo) => sum + repo.stargazers_count, 0) ?? 0;

  return {
    username,
    profile: profileRes.profile,
    error: profileRes.error,
    totalStars,
    topRepo: reposRes.repos?.repos[0] ?? null,
    streaks: streaksRes.streaks,
    languages: languagesRes.languages,
  };
}

type Summary = Awaited<ReturnType<typeof loadProfileSummary>>;

function MetricRow({
  label,
  leftValue,
  rightValue,
  leftNumeric,
  rightNumeric,
}: {
  label: string;
  leftValue: string;
  rightValue: string;
  leftNumeric?: number;
  rightNumeric?: number;
}) {
  const leftLeads =
    leftNumeric !== undefined && rightNumeric !== undefined && leftNumeric > rightNumeric;
  const rightLeads =
    leftNumeric !== undefined && rightNumeric !== undefined && rightNumeric > leftNumeric;

  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-gh-gray-2 py-3 text-sm last:border-b-0">
      <div
        className={`gh-stat-number text-left font-semibold ${
          leftLeads ? "text-gh-green-text" : "text-gh-gray-7"
        }`}
      >
        {leftValue}
      </div>
      <div className="text-xs font-medium uppercase tracking-wide text-gh-gray-5">{label}</div>
      <div
        className={`gh-stat-number text-right font-semibold ${
          rightLeads ? "text-gh-green-text" : "text-gh-gray-7"
        }`}
      >
        {rightValue}
      </div>
    </div>
  );
}

function ProfileColumnHeader({ summary }: { summary: Summary }) {
  if (!summary.profile) {
    return (
      <div className="flex flex-col items-center gap-2 text-center">
        <p className="font-semibold text-gh-gray-7">@{summary.username}</p>
        <p className="text-xs text-red-600">{summary.error ?? "Unable to load profile"}</p>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <GitHubAvatar
        login={summary.profile.login}
        src={summary.profile.avatar_url}
        size={48}
      />
      <div className="min-w-0">
        <Link
          href={`/${encodeURIComponent(summary.profile.login)}`}
          className={`${ghLink} block truncate text-base font-semibold`}
        >
          {summary.profile.name ?? summary.profile.login}
        </Link>
        <p className="truncate text-xs text-gh-gray-5">@{summary.profile.login}</p>
      </div>
    </div>
  );
}

export default async function ComparePage({ searchParams }: ComparePageProps) {
  const params = await searchParams;
  const u1 = params.u1?.trim() || "torvalds";
  const u2 = params.u2?.trim() || "karpathy";

  const [left, right] = await Promise.all([
    loadProfileSummary(u1),
    loadProfileSummary(u2),
  ]);

  return (
    <div className="app-page-scroll w-full max-w-none">
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 sm:px-6 sm:py-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-[-0.02em] text-gh-gray-7 sm:text-4xl">
          Compare GitHub Developers
        </h1>
        <p className="text-sm text-gh-gray-5">
          Side-by-side snapshot of public repositories, stars, streaks, consistency, and languages.
        </p>
      </header>

      <CompareForm initialLeft={u1} initialRight={u2} />

      <div className="flex flex-wrap items-center gap-2 text-xs text-gh-gray-5">
        <span>Presets:</span>
        <Link href="/compare?u1=torvalds&u2=karpathy" className={ghLink}>
          torvalds vs karpathy
        </Link>
        <span aria-hidden>·</span>
        <Link href="/compare?u1=gaearon&u2=tj" className={ghLink}>
          gaearon vs tj
        </Link>
      </div>

      <BentoReveal>
        <Card padding="lg" className="space-y-5">
        <div className="grid gap-4 border-b border-gh-gray-2 pb-4 sm:grid-cols-2">
          <ProfileColumnHeader summary={left} />
          <div className="sm:flex sm:justify-end">
            <ProfileColumnHeader summary={right} />
          </div>
        </div>

        <div>
          <MetricRow
            label="Followers"
            leftValue={formatCount(left.profile?.followers ?? 0)}
            rightValue={formatCount(right.profile?.followers ?? 0)}
            leftNumeric={left.profile?.followers ?? 0}
            rightNumeric={right.profile?.followers ?? 0}
          />
          <MetricRow
            label="Public Repos"
            leftValue={formatCount(left.profile?.public_repos ?? 0)}
            rightValue={formatCount(right.profile?.public_repos ?? 0)}
            leftNumeric={left.profile?.public_repos ?? 0}
            rightNumeric={right.profile?.public_repos ?? 0}
          />
          <MetricRow
            label="Top Repo Stars"
            leftValue={formatStarCount(left.totalStars)}
            rightValue={formatStarCount(right.totalStars)}
            leftNumeric={left.totalStars}
            rightNumeric={right.totalStars}
          />
          <MetricRow
            label="Current Streak"
            leftValue={`${formatCount(left.streaks?.current ?? 0)}d`}
            rightValue={`${formatCount(right.streaks?.current ?? 0)}d`}
            leftNumeric={left.streaks?.current ?? 0}
            rightNumeric={right.streaks?.current ?? 0}
          />
          <MetricRow
            label="Longest Streak"
            leftValue={`${formatCount(left.streaks?.longest ?? 0)}d`}
            rightValue={`${formatCount(right.streaks?.longest ?? 0)}d`}
            leftNumeric={left.streaks?.longest ?? 0}
            rightNumeric={right.streaks?.longest ?? 0}
          />
          <MetricRow
            label="Active Days (1y)"
            leftValue={formatCount(left.streaks?.totalActiveDays ?? 0)}
            rightValue={formatCount(right.streaks?.totalActiveDays ?? 0)}
            leftNumeric={left.streaks?.totalActiveDays ?? 0}
            rightNumeric={right.streaks?.totalActiveDays ?? 0}
          />
          <MetricRow
            label="Consistency"
            leftValue={
              left.streaks?.consistencyScore
                ? `${left.streaks.consistencyScore.score}/100 (${left.streaks.consistencyScore.grade})`
                : "N/A"
            }
            rightValue={
              right.streaks?.consistencyScore
                ? `${right.streaks.consistencyScore.score}/100 (${right.streaks.consistencyScore.grade})`
                : "N/A"
            }
            leftNumeric={left.streaks?.consistencyScore?.score}
            rightNumeric={right.streaks?.consistencyScore?.score}
          />
        </div>
      </Card>
      </BentoReveal>

      <div className="grid gap-6 md:grid-cols-2">
        <BentoReveal>
          <Card padding="lg" className="h-full space-y-4">
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-gh-gray-7">@{u1} Top Languages</h2>
            <LanguagesBreakdown languages={left.languages} />
          </Card>
        </BentoReveal>
        <BentoReveal>
          <Card padding="lg" className="h-full space-y-4">
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-gh-gray-7">@{u2} Top Languages</h2>
            <LanguagesBreakdown languages={right.languages} />
          </Card>
        </BentoReveal>
      </div>
      </div>
    </div>
  );
}

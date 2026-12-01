import { Card } from "@/components/ui/Card";
import type {
  CollabStyle,
  DiversityReport,
  PeakPeriod,
  UserMetricsPercentiles,
} from "@/lib/analytics-metrics";
import { formatCount } from "@/lib/format";

type DeveloperInsightsProps = {
  peakPeriod: PeakPeriod | null;
  collabStyle: CollabStyle | null;
  diversity: DiversityReport | null;
  percentiles: UserMetricsPercentiles | null;
};

const COLLAB_LABELS: Record<CollabStyle["style"], string> = {
  maintainer: "Maintainer",
  collaborator: "Collaborator",
  explorer: "Ecosystem Explorer",
  "lone-wolf": "Solo Builder",
};

function PercentileColumn({ label, value }: { label: string; value: number }) {
  const rounded = Math.round(value);
  const clampedHeight = Math.max(12, Math.min(100, rounded));

  return (
    <div
      className="flex min-w-0 flex-col items-center gap-1.5"
      title={`${label}: Top ${Math.max(1, 100 - rounded)}%`}
    >
      <span className="gh-stat-number text-xs font-semibold text-gh-gray-7">
        Top {Math.max(1, 100 - rounded)}%
      </span>
      <div className="flex h-20 w-full items-end overflow-hidden rounded-lg border border-[var(--color-border-default)] bg-gh-gray-0 p-1">
        <div
          className="w-full rounded-md transition-[height] duration-500 [transition-timing-function:cubic-bezier(0.25,1,0.5,1)]"
          style={{
            height: `${clampedHeight}%`,
            background: "linear-gradient(180deg, #30d158 0%, rgba(48, 209, 88, 0.45) 100%)",
          }}
          aria-hidden
        />
      </div>
      <span className="w-full truncate text-center text-[11px] font-medium text-gh-gray-5">
        {label}
      </span>
    </div>
  );
}

export function DeveloperInsights({
  peakPeriod,
  collabStyle,
  diversity,
  percentiles,
}: DeveloperInsightsProps) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {peakPeriod ? (
        <Card interactive className="dashboard-metric-card space-y-2.5 rounded-xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-gh-gray-5">
            Coding Rhythm
          </p>
          <p className="text-xl font-semibold tracking-tight text-gh-gray-7">
            {peakPeriod.description}
          </p>
          <p className="text-sm text-gh-gray-5">
            Peak window:{" "}
            <span className="font-mono font-medium text-gh-gray-7">
              {peakPeriod.sessionWindow} UTC
            </span>{" "}
            (busiest around {peakPeriod.peakHourLabel})
          </p>
        </Card>
      ) : null}

      {collabStyle ? (
        <Card interactive className="dashboard-metric-card space-y-2.5 rounded-xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-gh-gray-5">
            Collaboration Style
          </p>
          <p className="text-xl font-semibold tracking-tight text-gh-gray-7">
            {COLLAB_LABELS[collabStyle.style]}
          </p>
          <p className="text-sm leading-relaxed text-gh-gray-5">{collabStyle.description}</p>
        </Card>
      ) : null}

      {diversity ? (
        <Card interactive className="dashboard-metric-card space-y-2.5 rounded-xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-gh-gray-5">
            Portfolio Diversity
          </p>
          <p className="text-xl font-semibold tracking-tight text-gh-gray-7">
            <span className="gh-stat-number">{formatCount(diversity.score)}</span>/100
            <span className="ml-2 text-xs font-normal text-gh-gray-5">
              ({diversity.languageCount} languages · {diversity.topicCount} topics)
            </span>
          </p>
          <p className="text-sm leading-relaxed text-gh-gray-5">{diversity.summary}</p>
        </Card>
      ) : null}

      {percentiles ? (
        <Card interactive className="dashboard-metric-card space-y-3 rounded-xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-gh-gray-5">
            Estimated GitHub Percentiles
          </p>
          <div className="grid grid-cols-3 gap-3 pt-1">
            <PercentileColumn label="Stars" value={percentiles.starsPercentile} />
            <PercentileColumn label="Repos" value={percentiles.reposPercentile} />
            <PercentileColumn label="Followers" value={percentiles.followersPercentile} />
          </div>
        </Card>
      ) : null}
    </div>
  );
}

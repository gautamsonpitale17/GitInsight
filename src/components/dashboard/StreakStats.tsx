import { StreakTimeline } from "@/components/charts/StreakTimeline";
import { Card } from "@/components/ui/Card";
import { toUTCDateKey } from "@/lib/date-utils";
import { formatCount, formatDateKey } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { StreakData, StreakTimelinePoint } from "@/types/github";

const ACTIVE_DAYS_YEAR = 365;
const RING_RADIUS = 38;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

type StreakStatsProps = {
  data: StreakData;
};

function wasActiveToday(lastActive: string): boolean {
  if (!lastActive) {
    return false;
  }

  return lastActive === toUTCDateKey(new Date());
}

function summarizeTimeline(timeline: StreakTimelinePoint[]) {
  let activeCount = 0;
  let runCount = 0;
  let prevActive = false;

  for (const point of timeline) {
    if (point.active) {
      activeCount += 1;
      if (!prevActive) {
        runCount += 1;
      }
    }
    prevActive = point.active;
  }

  const avgRun = runCount > 0 ? Math.round((activeCount / runCount) * 10) / 10 : 0;

  return {
    activeCount,
    runCount,
    avgRun,
    last14: timeline.slice(-14),
  };
}

function gradeAccentClasses(grade: string): string {
  switch (grade) {
    case "A+":
    case "A":
      return "border-[#30d158]/40 bg-[#30d158]/15 text-[#30d158]";
    case "B":
      return "border-[#2997ff]/40 bg-[#2997ff]/15 text-[#2997ff]";
    case "C":
      return "border-[#ff9f0a]/40 bg-[#ff9f0a]/15 text-[#ff9f0a]";
    default:
      return "border-[var(--color-border-muted)] bg-gh-surface text-gh-gray-6";
  }
}

export function StreakStats({ data }: StreakStatsProps) {
  const activeDaysPercent = Math.min(
    100,
    (data.totalActiveDays / ACTIVE_DAYS_YEAR) * 100,
  );
  const roundedActivePct = Math.round(activeDaysPercent);
  const ringOffset = RING_CIRCUMFERENCE * (1 - activeDaysPercent / 100);

  const isActiveStreak = data.current > 0;
  const showNudge = data.current === 0 && !wasActiveToday(data.lastActive);

  const maxStreakRef = Math.max(1, data.current, data.longest);
  const currentBarPct =
    data.current > 0 ? Math.max(12, Math.round((data.current / maxStreakRef) * 100)) : 0;
  const longestBarPct =
    data.longest > 0 ? Math.max(12, Math.round((data.longest / maxStreakRef) * 100)) : 0;
  const pacePct =
    data.longest > 0 ? Math.min(100, Math.round((data.current / data.longest) * 100)) : 0;

  const timeline = data.timeline ?? [];
  const timelineStats = summarizeTimeline(timeline);
  const consistency = data.consistencyScore;

  return (
    <div className="streak-stats w-full min-w-0 space-y-5">
      <div className="grid gap-4 md:grid-cols-3">
        {/* Panel 1: Annual Activity Radial Gauge */}
        <Card padding="md" className="flex min-w-0 items-center gap-4 bg-gh-gray-0">
          <div
            className="relative h-24 w-24 shrink-0"
            role="progressbar"
            aria-valuenow={data.totalActiveDays}
            aria-valuemin={0}
            aria-valuemax={ACTIVE_DAYS_YEAR}
            aria-label={`${data.totalActiveDays} of ${ACTIVE_DAYS_YEAR} active days (${roundedActivePct}%)`}
          >
            <svg viewBox="0 0 96 96" className="h-full w-full -rotate-90" aria-hidden>
              <defs>
                <linearGradient id="streakRingGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#30d158" />
                  <stop offset="100%" stopColor="#176935" />
                </linearGradient>
              </defs>
              <circle
                cx="48"
                cy="48"
                r={RING_RADIUS}
                fill="none"
                stroke="var(--color-heatmap-0)"
                strokeWidth="8"
              />
              {activeDaysPercent > 0 ? (
                <circle
                  cx="48"
                  cy="48"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="url(#streakRingGrad)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                />
              ) : null}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="gh-stat-number text-lg font-semibold leading-none text-gh-gray-7">
                {roundedActivePct}%
              </span>
              <span className="mt-0.5 text-[10px] font-medium uppercase tracking-wide text-gh-gray-5">
                year
              </span>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-gh-gray-5">
                Active Days
              </p>
              <p className="mt-0.5 flex items-baseline gap-1">
                <span className="gh-stat-number text-2xl font-semibold tracking-tight text-gh-gray-7">
                  {formatCount(data.totalActiveDays)}
                </span>
                <span className="text-xs text-gh-gray-5">/ {ACTIVE_DAYS_YEAR}</span>
              </p>
            </div>

            <div className="streak-progress grid h-3.5 w-full grid-cols-12 items-end gap-0.5" aria-hidden>
              {Array.from({ length: 12 }, (_, index) => {
                const threshold = ((index + 1) / 12) * 100;
                const prevThreshold = (index / 12) * 100;
                const isFilled = activeDaysPercent >= threshold - 4;
                const isPartial = !isFilled && activeDaysPercent > prevThreshold;
                return (
                  <div
                    key={index}
                    className={cn(
                      "h-full rounded-[2px]",
                      isFilled
                        ? "bg-[#30d158]"
                        : isPartial
                          ? "bg-[#30d158]/45"
                          : "bg-gh-surface",
                    )}
                  />
                );
              })}
            </div>

            {data.lastActive ? (
              <p className="truncate text-[11px] text-gh-gray-5">
                Last push: <span className="text-gh-gray-6">{formatDateKey(data.lastActive)}</span>
              </p>
            ) : null}
          </div>
        </Card>

        {/* Panel 2: Current vs Longest Streak Visual Bars */}
        <Card padding="md" className="flex min-w-0 flex-col justify-between gap-3 bg-gh-gray-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-gh-gray-5">
              Streak Momentum
            </p>
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                isActiveStreak
                  ? "border-[#30d158]/35 bg-[#30d158]/10 text-[#30d158]"
                  : "border-[var(--color-border-default)] bg-gh-surface text-gh-gray-5",
              )}
            >
              {isActiveStreak ? "Active" : "Paused"}
            </span>
          </div>

          <div
            className="grid grid-cols-2 items-end gap-3"
            role="img"
            aria-label={`Current streak ${data.current} days compared to longest streak ${data.longest} days`}
          >
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[11px] font-medium text-gh-gray-5">Current</span>
                <span
                  className={cn(
                    "gh-stat-number text-sm font-semibold",
                    isActiveStreak ? "text-[#30d158]" : "text-gh-gray-5",
                  )}
                >
                  {formatCount(data.current)}d
                </span>
              </div>
              <div className="flex h-20 w-full items-end overflow-hidden rounded-lg border border-[var(--color-border-default)] bg-gh-surface p-1">
                {currentBarPct > 0 ? (
                  <div
                    className="w-full rounded-md"
                    style={{
                      height: `${currentBarPct}%`,
                      background:
                        "linear-gradient(180deg, #30d158 0%, rgba(48, 209, 88, 0.42) 100%)",
                    }}
                  />
                ) : null}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[11px] font-medium text-gh-gray-5">Longest</span>
                <span className="gh-stat-number text-sm font-semibold text-gh-gray-7">
                  {formatCount(data.longest)}d
                </span>
              </div>
              <div className="flex h-20 w-full items-end overflow-hidden rounded-lg border border-[var(--color-border-default)] bg-gh-surface p-1">
                {longestBarPct > 0 ? (
                  <div
                    className="w-full rounded-md"
                    style={{
                      height: `${longestBarPct}%`,
                      background:
                        "linear-gradient(180deg, #2997ff 0%, rgba(41, 151, 255, 0.38) 100%)",
                    }}
                  />
                ) : null}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-gh-gray-5">
            {data.longest === 0
              ? "No recorded push streak yet"
              : data.current >= data.longest
                ? "Matching all-time record"
                : `${pacePct}% of personal best (${formatCount(data.longest - data.current)}d to beat)`}
          </p>
        </Card>

        {/* Panel 3: Consistency Gauge & 14-Day Pulse */}
        <Card padding="md" className="flex min-w-0 flex-col justify-between gap-3 bg-gh-gray-0">
          {consistency ? (
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-gh-gray-5">
                  26-Week Consistency
                </p>
                <p className="mt-0.5 flex items-baseline gap-1">
                  <span className="gh-stat-number text-2xl font-semibold tracking-tight text-gh-gray-7">
                    {consistency.score}
                  </span>
                  <span className="text-xs text-gh-gray-5">/ 100</span>
                </p>
              </div>
              <span
                className={cn(
                  "flex h-10 min-w-10 items-center justify-center rounded-xl border px-2.5 font-mono text-base font-bold",
                  gradeAccentClasses(consistency.grade),
                )}
              >
                {consistency.grade}
              </span>
            </div>
          ) : (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-gh-gray-5">
                90-Day Pulse
              </p>
              <p className="mt-0.5 flex items-baseline gap-1">
                <span className="gh-stat-number text-2xl font-semibold tracking-tight text-gh-gray-7">
                  {timelineStats.activeCount}
                </span>
                <span className="text-xs text-gh-gray-5">/ {timeline.length || 90}d</span>
              </p>
            </div>
          )}

          {timelineStats.last14.length > 0 ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-gh-gray-5">
                <span>Last 14 days</span>
                <span className="gh-stat-number text-gh-gray-6">
                  {timelineStats.last14.filter((p) => p.active).length}/14 active
                </span>
              </div>
              <div
                className="grid h-10 grid-cols-14 items-end gap-1 rounded-lg border border-[var(--color-border-default)] bg-gh-surface p-1.5"
                role="img"
                aria-label={`Last 14 days activity: ${timelineStats.last14.filter((p) => p.active).length} active days`}
              >
                {timelineStats.last14.map((point) => (
                  <div
                    key={point.date}
                    title={
                      point.active
                        ? `${formatDateKey(point.date)}: ${point.streakLength}-day streak`
                        : `${formatDateKey(point.date)}: No push`
                    }
                    className={cn(
                      "w-full rounded-[2px]",
                      point.inCurrentStreak
                        ? "h-full bg-[#30d158]"
                        : point.active
                          ? "h-3/4 bg-[#249b4b]"
                          : "h-1.5 bg-[var(--color-heatmap-0)]",
                    )}
                  />
                ))}
              </div>
            </div>
          ) : null}

          <p className="text-[11px] text-gh-gray-5">
            {timeline.length > 0 ? (
              <>
                <span className="gh-stat-number font-medium text-gh-gray-6">
                  {timelineStats.runCount}
                </span>{" "}
                streak {timelineStats.runCount === 1 ? "run" : "runs"} · avg{" "}
                <span className="gh-stat-number font-medium text-gh-gray-6">
                  {timelineStats.avgRun}d
                </span>{" "}
                over {timeline.length}d
              </>
            ) : (
              "Rolling 90-day timeline telemetry"
            )}
          </p>
        </Card>
      </div>

      {timeline.length > 0 ? (
        <Card padding="md" className="streak-timeline-section bg-gh-gray-0">
          <StreakTimeline data={timeline} />
        </Card>
      ) : null}

      {showNudge ? (
        <p className="max-w-full rounded-xl border border-[var(--color-border-default)] bg-gh-gray-0 px-4 py-3 text-sm text-gh-gray-6">
          Push something today to start a new streak!
        </p>
      ) : null}
    </div>
  );
}

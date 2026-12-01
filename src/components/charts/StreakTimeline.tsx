"use client";

import { useMemo } from "react";
import { Bar } from "recharts/es6/cartesian/Bar";
import { BarChart } from "recharts/es6/chart/BarChart";
import { Cell } from "recharts/es6/component/Cell";
import { ResponsiveContainer } from "recharts/es6/component/ResponsiveContainer";
import { Tooltip } from "recharts/es6/component/Tooltip";
import { ChartFigure } from "@/components/accessibility/ChartFigure";
import { useChartInView } from "@/components/charts/ChartInView";
import { ChartEmptyState } from "@/components/ui/ChartEmptyState";
import { STREAK_TIMELINE_DAYS } from "@/lib/streak-timeline";
import { EMPTY_COPY, formatCount, formatDateKey, formatDisplayDate } from "@/lib/format";
import { colorVar } from "@/lib/theme-colors";
import type { StreakTimelinePoint } from "@/types/github";

const TIMELINE_HEIGHT = 88;
const BAR_RADIUS: [number, number, number, number] = [2, 2, 1, 1];

type StreakTimelineProps = {
  data: StreakTimelinePoint[];
};

type ChartPoint = StreakTimelinePoint & {
  tooltipDate: string;
};

function formatTimelineDate(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    return dateKey;
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return formatDisplayDate(date);
}

type TimelineTooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ChartPoint }>;
};

function TimelineTooltip({ active, payload }: TimelineTooltipProps) {
  if (!active || !payload?.length) {
    return null;
  }

  const point = payload[0]?.payload as ChartPoint | undefined;
  if (!point) {
    return null;
  }

  return (
    <div className="chart-tooltip rounded-lg px-3 py-2 text-xs shadow-lg">
      <p className="opacity-75">{point.tooltipDate}</p>
      {point.active ? (
        <p className="font-medium">
          <span className="gh-stat-number">{formatCount(point.streakLength)}</span>
          -day streak
          {point.inCurrentStreak ? (
            <span className="ml-1 text-[#30d158]">· current</span>
          ) : null}
        </p>
      ) : (
        <p className="font-medium opacity-90">No push activity</p>
      )}
    </div>
  );
}

export function StreakTimeline({ data }: StreakTimelineProps) {
  const { ref, isInView, prefersReducedMotion, animate } = useChartInView();

  const chartData = useMemo<ChartPoint[]>(
    () =>
      data.map((entry) => ({
        ...entry,
        tooltipDate: formatTimelineDate(entry.date),
      })),
    [data],
  );

  const hasActivity = chartData.some((point) => point.active);
  const peakStreak = chartData.reduce(
    (max, point) => Math.max(max, point.streakLength),
    0,
  );
  const firstLabel = data[0] ? formatDateKey(data[0].date) : "";
  const lastLabel = data.length > 0 ? formatDateKey(data[data.length - 1].date) : "";
  const chartLabel = hasActivity
    ? `Streak timeline for the last ${STREAK_TIMELINE_DAYS} days. Longest streak in this window: ${formatCount(peakStreak)} days.`
    : `Streak timeline for the last ${STREAK_TIMELINE_DAYS} days. No push activity in this window.`;

  if (!hasActivity) {
    return <ChartEmptyState message={EMPTY_COPY.streakTimeline} />;
  }

  return (
    <div className="streak-timeline w-full min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-gh-gray-5">
          {STREAK_TIMELINE_DAYS}-day streak progression
        </p>
        <div className="flex items-center gap-3 text-[11px] text-gh-gray-5">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#30d158]" aria-hidden />
            Current
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: colorVar.accentGreen }}
              aria-hidden
            />
            Prior
          </span>
        </div>
      </div>
      <ChartFigure
        label={chartLabel}
        className={[
          "w-full min-w-0 max-w-full",
          !prefersReducedMotion ? `chart-fade-enter${isInView ? " is-inview" : ""}` : undefined,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div
          ref={ref}
          className="streak-timeline__chart w-full min-w-0"
          style={{ height: TIMELINE_HEIGHT }}
        >
          {isInView ? (
            <ResponsiveContainer width="100%" height={TIMELINE_HEIGHT} minWidth={0}>
              <BarChart data={chartData} margin={{ top: 4, right: 0, left: 0, bottom: 0 }} barCategoryGap={1}>
                <defs>
                  <linearGradient id="streakBarGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={colorVar.accentGreen} stopOpacity={0.9} />
                    <stop offset="100%" stopColor={colorVar.accentGreen} stopOpacity={0.35} />
                  </linearGradient>
                  <linearGradient id="streakCurrentGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#30d158" stopOpacity={1} />
                    <stop offset="100%" stopColor={colorVar.accentGreenEmphasis} stopOpacity={0.5} />
                  </linearGradient>
                </defs>
                <Tooltip
                  content={<TimelineTooltip />}
                  cursor={{ fill: colorVar.chartCursorGreen }}
                  isAnimationActive={animate}
                />
                <Bar
                  dataKey="streakLength"
                  radius={BAR_RADIUS}
                  background={{ fill: "var(--color-heatmap-0)", radius: 2 }}
                  isAnimationActive={animate}
                  animationDuration={650}
                >
                  {chartData.map((point) => (
                    <Cell
                      key={point.date}
                      fill={
                        !point.active
                          ? "transparent"
                          : point.inCurrentStreak
                            ? "url(#streakCurrentGrad)"
                            : "url(#streakBarGrad)"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div aria-hidden style={{ height: TIMELINE_HEIGHT }} />
          )}
        </div>
        <div className="mt-1 flex justify-between text-xs text-gh-gray-5">
          <span>{firstLabel}</span>
          <span className="text-gh-gray-6">
            Peak{" "}
            <span className="gh-stat-number font-medium text-gh-gray-7">
              {formatCount(peakStreak)}
            </span>{" "}
            days
          </span>
          <span>{lastLabel}</span>
        </div>
      </ChartFigure>
    </div>
  );
}

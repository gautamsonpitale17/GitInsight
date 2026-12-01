"use client";

import { useCallback } from "react";
import { ChartFigure } from "@/components/accessibility/ChartFigure";
import { ChartInView } from "@/components/charts/ChartInView";
import { Bar } from "recharts/es6/cartesian/Bar";
import { XAxis } from "recharts/es6/cartesian/XAxis";
import { YAxis } from "recharts/es6/cartesian/YAxis";
import { BarChart } from "recharts/es6/chart/BarChart";
import { ResponsiveContainer } from "recharts/es6/component/ResponsiveContainer";
import { Tooltip } from "recharts/es6/component/Tooltip";
import { formatCount, formatStarCount } from "@/lib/format";
import { colorVar } from "@/lib/theme-colors";

export type RepoChartMetric = "traction" | "score";

export interface RepoChartPoint {
  name: string;
  shortName: string;
  stars: number;
  forks: number;
  score: number;
  language: string | null;
  languageColor: string;
  updatedAgo: string;
  forkRatio: string;
  htmlUrl: string;
}

type RepoComparisonChartProps = {
  data: RepoChartPoint[];
  metric: RepoChartMetric;
};

type RepoTooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: RepoChartPoint }>;
};

function RepoTooltip({ active, payload }: RepoTooltipProps) {
  if (!active || !payload?.length) {
    return null;
  }

  const point = payload[0]?.payload;
  if (!point) {
    return null;
  }

  return (
    <div className="chart-tooltip min-w-[180px] space-y-1.5 rounded-lg px-3 py-2 text-xs shadow-lg">
      <div className="flex items-center justify-between gap-3">
        <span className="truncate font-semibold">{point.name}</span>
        {point.language ? (
          <span className="inline-flex shrink-0 items-center gap-1 opacity-85">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: point.languageColor }}
              aria-hidden
            />
            {point.language}
          </span>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 pt-0.5">
        <span className="opacity-75">Stars</span>
        <span className="gh-stat-number text-right font-semibold">
          {formatCount(point.stars)}
        </span>
        <span className="opacity-75">Forks</span>
        <span className="gh-stat-number text-right font-semibold">
          {formatCount(point.forks)}
        </span>
        <span className="opacity-75">Impact score</span>
        <span className="gh-stat-number text-right font-semibold">
          {point.score}/100
        </span>
        <span className="opacity-75">Fork ratio</span>
        <span className="gh-stat-number text-right font-medium">{point.forkRatio}</span>
      </div>
      <p className="pt-0.5 text-[11px] opacity-70">{point.updatedAgo}</p>
    </div>
  );
}

const CHART_HEIGHT = 232;

export function RepoComparisonChart({ data, metric }: RepoComparisonChartProps) {
  const handleBarClick = useCallback((entry: unknown) => {
    const point =
      entry && typeof entry === "object" && "payload" in entry
        ? (entry as { payload?: RepoChartPoint }).payload
        : (entry as RepoChartPoint | undefined);

    if (point?.htmlUrl) {
      window.open(point.htmlUrl, "_blank", "noopener,noreferrer");
    }
  }, []);

  const label =
    metric === "score"
      ? `Repository impact score bar chart across ${data.length} repositories.`
      : `Repository stars and forks comparison bar chart across ${data.length} repositories.`;

  return (
    <ChartFigure label={label}>
      <ChartInView className="w-full" style={{ minHeight: CHART_HEIGHT }}>
        <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
          <BarChart
            data={data}
            margin={{ top: 8, right: 6, left: 0, bottom: 8 }}
            barGap={4}
          >
            <defs>
              <linearGradient id="repoStarsGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#30d158" stopOpacity={1} />
                <stop
                  offset="100%"
                  stopColor={colorVar.accentGreenEmphasis}
                  stopOpacity={0.48}
                />
              </linearGradient>
              <linearGradient id="repoForksGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2997ff" stopOpacity={0.95} />
                <stop offset="100%" stopColor="#2997ff" stopOpacity={0.38} />
              </linearGradient>
              <linearGradient id="repoScoreGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#30d158" stopOpacity={1} />
                <stop
                  offset="100%"
                  stopColor={colorVar.accentGreen}
                  stopOpacity={0.42}
                />
              </linearGradient>
            </defs>

            <XAxis
              dataKey="shortName"
              axisLine={false}
              tickLine={false}
              interval={0}
              tick={{ fill: colorVar.fgMuted, fontSize: 11 }}
            />
            <YAxis
              domain={metric === "score" ? [0, 100] : [0, "auto"]}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
              width={40}
              tickFormatter={(value) =>
                metric === "score" ? `${value}` : formatStarCount(Number(value))
              }
              tick={{ fill: colorVar.fgMuted, fontSize: 11 }}
            />
            <Tooltip
              content={<RepoTooltip />}
              cursor={{ fill: colorVar.chartCursorGreen }}
            />

            {metric === "traction" ? (
              <>
                <Bar
                  dataKey="stars"
                  name="Stars"
                  fill="url(#repoStarsGrad)"
                  radius={[5, 5, 3, 3]}
                  maxBarSize={24}
                  background={{ fill: "var(--color-heatmap-0)", radius: 5 }}
                  cursor="pointer"
                  onClick={handleBarClick}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="forks"
                  name="Forks"
                  fill="url(#repoForksGrad)"
                  radius={[5, 5, 3, 3]}
                  maxBarSize={24}
                  background={{ fill: "var(--color-heatmap-0)", radius: 5 }}
                  cursor="pointer"
                  onClick={handleBarClick}
                  isAnimationActive={false}
                />
              </>
            ) : (
              <Bar
                dataKey="score"
                name="Impact score"
                fill="url(#repoScoreGrad)"
                radius={[6, 6, 4, 4]}
                maxBarSize={36}
                background={{ fill: "var(--color-heatmap-0)", radius: 6 }}
                cursor="pointer"
                onClick={handleBarClick}
                isAnimationActive={false}
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      </ChartInView>
    </ChartFigure>
  );
}


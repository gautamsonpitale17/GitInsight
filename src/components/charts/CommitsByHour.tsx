"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useContainerWidth } from "@/hooks/useContainerWidth";
import { createPortal } from "react-dom";
import { ChartEmptyState } from "@/components/ui/ChartEmptyState";
import { EMPTY_COPY } from "@/lib/format";
import { getClampedTooltipPosition } from "@/lib/tooltip-position";
import { useInView } from "@/hooks/useInView";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";

const HOURS = 24;
const BAR_AREA_HEIGHT = 120;
const LABEL_ROW_HEIGHT = 22;
const CHART_TOP = 6;
const BAR_GAP = 4;

/** Fixed SVG coordinate space; rendered width scales to 100% of the container. */
const VIEWBOX_WIDTH = 360;
const VIEWBOX_HEIGHT = CHART_TOP + BAR_AREA_HEIGHT + LABEL_ROW_HEIGHT;
const SLOT_WIDTH = VIEWBOX_WIDTH / HOURS;
const BAR_WIDTH = Math.max(6, SLOT_WIDTH - BAR_GAP);

const HOUR_TICKS_DEFAULT: { hour: number; label: string }[] = [
  { hour: 0, label: "12am" },
  { hour: 6, label: "6am" },
  { hour: 12, label: "12pm" },
  { hour: 18, label: "6pm" },
];

/** Six labels for ~212px narrow dashboard slots. */
const HOUR_TICKS_NARROW: { hour: number; label: string }[] = [
  { hour: 0, label: "12am" },
  { hour: 4, label: "4am" },
  { hour: 8, label: "8am" },
  { hour: 12, label: "12pm" },
  { hour: 16, label: "4pm" },
  { hour: 20, label: "8pm" },
];

export interface CommitsByHourProps {
  /** Commit counts by hour; index 0 = midnight (0:00). */
  data: number[];
}

interface HourCell {
  hour: number;
  count: number;
}

interface TooltipState {
  cell: HourCell;
  left: number;
  top: number;
  transform: string;
}

function normalizeHourData(data: number[]): number[] {
  return Array.from({ length: HOURS }, (_, index) => Math.max(0, data[index] ?? 0));
}

function findPeakHour(counts: number[]): number {
  let peakHour = 0;
  let peakCount = counts[0] ?? 0;

  for (let hour = 1; hour < counts.length; hour += 1) {
    const count = counts[hour] ?? 0;
    if (count > peakCount) {
      peakCount = count;
      peakHour = hour;
    }
  }

  return peakHour;
}

function formatHourRange(hour: number): string {
  const endHour = (hour + 1) % HOURS;
  return `${hour}:00–${endHour}:00`;
}

function formatTooltip(hour: number, count: number): string {
  const commitLabel = count === 1 ? "1 commit" : `${count} commits`;
  return `${commitLabel} at ${hour}:00`;
}

function HourTooltip({
  cell,
  left,
  top,
  transform,
  visible,
}: {
  cell: HourCell;
  left: number;
  top: number;
  transform: string;
  visible: boolean;
}) {
  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      role="tooltip"
      className="chart-tooltip pointer-events-none fixed z-[100] rounded px-2 py-1.5 text-xs whitespace-nowrap shadow-lg transition-opacity duration-100"
      style={{
        left,
        top,
        transform,
        opacity: visible ? 1 : 0,
      }}
    >
      {formatTooltip(cell.hour, cell.count)}
    </div>,
    document.body,
  );
}

export function CommitsByHour({ data }: CommitsByHourProps) {
  const { ref: containerRef, isNarrow } = useContainerWidth();
  const isInView = useInView(containerRef);
  const hourTicks = isNarrow ? HOUR_TICKS_NARROW : HOUR_TICKS_DEFAULT;
  const prefersReducedMotion = usePrefersReducedMotion();
  const useCellAnimation = !prefersReducedMotion;

  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const counts = useMemo(() => normalizeHourData(data), [data]);
  const cells = useMemo<HourCell[]>(
    () =>
      counts.map((count, hour) => ({
        hour,
        count,
      })),
    [counts],
  );

  const peakHour = useMemo(() => findPeakHour(counts), [counts]);
  const maxCount = useMemo(() => Math.max(...counts, 1), [counts]);
  const totalCount = useMemo(() => counts.reduce((sum, n) => sum + n, 0), [counts]);

  const clearHideTimeout = useCallback(() => {
    if (hideTimeoutRef.current !== null) {
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
  }, []);

  const showTooltipForTarget = useCallback(
    (target: SVGRectElement, cell: HourCell) => {
      clearHideTimeout();
      const position = getClampedTooltipPosition(target.getBoundingClientRect());
      setTooltip({
        cell,
        left: position.left,
        top: position.top,
        transform: position.transform,
      });
      setTooltipVisible(true);
    },
    [clearHideTimeout],
  );

  const handleCellMouseEnter = useCallback(
    (event: React.MouseEvent<SVGRectElement>, cell: HourCell) => {
      showTooltipForTarget(event.currentTarget, cell);
    },
    [showTooltipForTarget],
  );

  const handleCellFocus = useCallback(
    (event: React.FocusEvent<SVGRectElement>, cell: HourCell) => {
      showTooltipForTarget(event.currentTarget, cell);
    },
    [showTooltipForTarget],
  );

  const handleCellMouseLeave = useCallback(() => {
    setTooltipVisible(false);
    clearHideTimeout();
    hideTimeoutRef.current = setTimeout(() => {
      setTooltip(null);
      hideTimeoutRef.current = null;
    }, 100);
  }, [clearHideTimeout]);

  useEffect(() => () => clearHideTimeout(), [clearHideTimeout]);

  if (totalCount === 0) {
    return <ChartEmptyState message={EMPTY_COPY.commitsHour} />;
  }

  return (
    <div className="w-full max-w-full">
      <p className="mb-2 text-xs text-fg-muted">
        Peak coding time: {formatHourRange(peakHour)}
      </p>

      <div ref={containerRef} className="relative w-full" data-hour-chart>
        <svg
          viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
          width="100%"
          role="img"
          aria-label={`Commit activity by hour of day. Peak at ${formatHourRange(peakHour)}.`}
          className="block h-auto w-full overflow-visible"
          preserveAspectRatio="xMidYMin meet"
        >
          <defs>
            <linearGradient id="hourBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-accent-green)" stopOpacity={0.95} />
              <stop offset="100%" stopColor="var(--color-accent-green)" stopOpacity={0.42} />
            </linearGradient>
            <linearGradient id="hourPeakBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#30d158" stopOpacity={1} />
              <stop offset="100%" stopColor="var(--color-accent-green-emphasis)" stopOpacity={0.55} />
            </linearGradient>
          </defs>

          {cells.map((cell) => {
            const x = cell.hour * SLOT_WIDTH + BAR_GAP / 2;
            const barHeight =
              cell.count > 0
                ? Math.max(8, Math.round((cell.count / maxCount) * BAR_AREA_HEIGHT))
                : 0;
            const y = CHART_TOP + BAR_AREA_HEIGHT - barHeight;
            const isPeak = cell.hour === peakHour && cell.count > 0;

            return (
              <g key={cell.hour}>
                <rect
                  x={x}
                  y={CHART_TOP}
                  width={BAR_WIDTH}
                  height={BAR_AREA_HEIGHT}
                  rx={3}
                  ry={3}
                  fill="var(--color-heatmap-0)"
                  aria-hidden="true"
                />
                {barHeight > 0 ? (
                  <rect
                    x={x}
                    y={y}
                    width={BAR_WIDTH}
                    height={barHeight}
                    rx={3}
                    ry={3}
                    fill={isPeak ? "url(#hourPeakBarGrad)" : "url(#hourBarGrad)"}
                    tabIndex={0}
                    className={
                      useCellAnimation
                        ? `cursor-pointer heatmap-cell-enter${isInView ? " is-inview" : ""}`
                        : "cursor-pointer"
                    }
                    style={
                      useCellAnimation
                        ? { animationDelay: `${cell.hour * 10}ms` }
                        : undefined
                    }
                    aria-label={formatTooltip(cell.hour, cell.count)}
                    onMouseEnter={(event) => handleCellMouseEnter(event, cell)}
                    onMouseLeave={handleCellMouseLeave}
                    onFocus={(event) => handleCellFocus(event, cell)}
                    onBlur={handleCellMouseLeave}
                    onClick={(event) => showTooltipForTarget(event.currentTarget, cell)}
                  />
                ) : (
                  <rect
                    x={x}
                    y={CHART_TOP}
                    width={BAR_WIDTH}
                    height={BAR_AREA_HEIGHT}
                    rx={3}
                    ry={3}
                    fill="transparent"
                    tabIndex={0}
                    className="cursor-pointer"
                    aria-label={formatTooltip(cell.hour, cell.count)}
                    onMouseEnter={(event) => handleCellMouseEnter(event, cell)}
                    onMouseLeave={handleCellMouseLeave}
                    onFocus={(event) => handleCellFocus(event, cell)}
                    onBlur={handleCellMouseLeave}
                    onClick={(event) => showTooltipForTarget(event.currentTarget, cell)}
                  />
                )}
              </g>
            );
          })}

          {hourTicks.map(({ hour, label }) => (
            <text
              key={`${hour}-${label}`}
              x={hour * SLOT_WIDTH + SLOT_WIDTH / 2}
              y={CHART_TOP + BAR_AREA_HEIGHT + 14}
              textAnchor="middle"
              className="fill-fg-muted"
              fontSize={isNarrow ? 10 : 12}
            >
              {label}
            </text>
          ))}
        </svg>

        {tooltip ? (
          <HourTooltip
            cell={tooltip.cell}
            left={tooltip.left}
            top={tooltip.top}
            transform={tooltip.transform}
            visible={tooltipVisible}
          />
        ) : null}
      </div>
    </div>
  );
}

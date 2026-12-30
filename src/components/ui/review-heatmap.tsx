import { memo, useMemo } from 'react';
import { Pressable, View } from 'react-native';

import type { DayCount } from '@/data/stats-repository';

import { AppText } from './app-text';

/** Flat per-day review count, mirroring the stats repository's DayCount. */
export type DailyReview = DayCount;

/** One cell of the heatmap grid: a local calendar day and its review count. */
export type HeatmapCell = {
  /** Local day key (YYYY-MM-DD), matching the stats repository buckets. */
  day: string;
  count: number;
  date: Date;
  /** True for days after today — rendered as empty placeholders. */
  isFuture: boolean;
};

export type ReviewHeatmapProps = {
  /** Flat per-day review counts; missing days are filled with count=0. */
  data: DayCount[];
  /** Number of week columns to render (default 12). */
  weeks?: number;
  /** Called with the day key (YYYY-MM-DD) when a cell is pressed. */
  onDayPress?: (day: string) => void;
};

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

/** Day-of-week row indices (0 = Sunday) that get a text label. */
const DAY_LABELS: Record<number, string> = { 1: 'Mon', 3: 'Wed', 5: 'Fri' };

/** Representative counts for the legend squares, one per intensity level. */
const LEGEND_COUNTS = [0, 3, 8, 20, 31] as const;

/** 12px cell (h-3/w-3) + 4px gap (gap-1) between week columns. */
const COLUMN_WIDTH = 16;
/** Width of the day-label gutter left of the grid. */
const DAY_LABEL_WIDTH = 32;

const CELL_CLASS = 'h-3 w-3 rounded-[2px]';

/** Grayscale intensity ramp: dim surface for zero, then white at rising opacity. */
function intensityClass(count: number): string {
  if (count <= 0) return 'bg-surface';
  if (count <= 5) return 'bg-primary opacity-30';
  if (count <= 15) return 'bg-primary opacity-50';
  if (count <= 30) return 'bg-primary opacity-70';
  return 'bg-primary';
}

function pad2(value: number): string {
  return `${value}`.padStart(2, '0');
}

/** Local calendar day key (YYYY-MM-DD). Matches the stats repository's buckets. */
function dayKeyOf(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/**
 * Transforms flat per-day counts into a 7 x `weeks` grid (outer array = day of
 * week, 0 = Sunday; inner array = week column, oldest first). The grid ends on
 * the Saturday of the current week, so the last column may contain future days
 * (flagged via `isFuture`). Days missing from `dailyReviews` get count=0.
 */
export function buildHeatmapData(dailyReviews: DailyReview[], weeks: number): HeatmapCell[][] {
  const weekCount = Math.max(1, Math.floor(weeks));
  const counts = new Map<string, number>();
  for (const entry of dailyReviews) {
    counts.set(entry.day, entry.count);
  }

  const today = startOfDay(new Date());
  const end = addDays(today, 6 - today.getDay()); // Saturday of the current week
  const start = addDays(end, 1 - weekCount * 7); // Sunday `weekCount` weeks earlier

  const grid: HeatmapCell[][] = [];
  for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek += 1) {
    const row: HeatmapCell[] = [];
    for (let week = 0; week < weekCount; week += 1) {
      const date = addDays(start, week * 7 + dayOfWeek);
      const day = dayKeyOf(date);
      row.push({
        day,
        count: counts.get(day) ?? 0,
        date,
        isFuture: date.getTime() > today.getTime(),
      });
    }
    grid.push(row);
  }
  return grid;
}

type MonthLabel = { label: string; column: number };

/**
 * Month labels above the grid: one for the leftmost column, then one per column
 * containing the 1st of a new month. Labels on the last column are dropped (no
 * room to render), and the leftmost label is dropped when it would collide with
 * the first month-start label (month starts are always >= 4 columns apart, so
 * only the leftmost pair can collide).
 */
function buildMonthLabels(grid: HeatmapCell[][]): MonthLabel[] {
  const weekCount = grid[0]?.length ?? 0;
  if (weekCount === 0) return [];

  const firstMonth = grid[0][0].date.getMonth();
  const labels: MonthLabel[] = [{ label: MONTH_NAMES[firstMonth], column: 0 }];
  let currentMonth = firstMonth;

  for (let week = 0; week < weekCount - 1; week += 1) {
    for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek += 1) {
      const date = grid[dayOfWeek][week].date;
      if (date.getDate() === 1 && date.getMonth() !== currentMonth) {
        const entry: MonthLabel = { label: MONTH_NAMES[date.getMonth()], column: week };
        const existingIndex = labels.findIndex((l) => l.column === week);
        if (existingIndex >= 0) labels[existingIndex] = entry;
        else labels.push(entry);
        currentMonth = date.getMonth();
      }
    }
  }

  if (labels.length > 1 && labels[1].column - labels[0].column < 3) {
    labels.shift();
  }
  return labels;
}

function ReviewHeatmapComponent({ data, weeks = 12, onDayPress }: ReviewHeatmapProps) {
  const grid = useMemo(() => buildHeatmapData(data, weeks), [data, weeks]);
  const monthLabels = useMemo(() => buildMonthLabels(grid), [grid]);
  const weekCount = grid[0]?.length ?? 0;

  const renderCell = (cell: HeatmapCell) => {
    if (cell.isFuture) {
      // Empty placeholder keeps the grid rectangular, like GitHub.
      return <View key={cell.day} className="h-3 w-3" />;
    }
    const accessibilityLabel = `${cell.day}: ${cell.count} ${cell.count === 1 ? 'review' : 'reviews'}`;
    const className = `${CELL_CLASS} ${intensityClass(cell.count)}`;
    if (!onDayPress) {
      return (
        <View key={cell.day} accessible accessibilityLabel={accessibilityLabel} className={className} />
      );
    }
    return (
      <Pressable
        key={cell.day}
        onPress={() => onDayPress(cell.day)}
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        /* 12px visual cell + 16px per side = 44pt minimum touch target. */
        hitSlop={16}
        className={`${className} active:opacity-70`}
      />
    );
  };

  return (
    <View>
      {/* Month labels, absolutely positioned over their week columns. */}
      <View style={{ height: 16, marginLeft: DAY_LABEL_WIDTH }}>
        {monthLabels.map(({ label, column }) => (
          <AppText
            key={`${column}-${label}`}
            variant="muted"
            style={{ position: 'absolute', left: column * COLUMN_WIDTH, fontSize: 10, lineHeight: 16 }}
          >
            {label}
          </AppText>
        ))}
      </View>

      <View className="flex-row">
        {/* Day-of-week gutter (Mon / Wed / Fri), rows aligned with the grid. */}
        <View style={{ width: DAY_LABEL_WIDTH }} className="gap-1">
          {grid.map((row, dayOfWeek) => (
            <View key={dayOfWeek} className="h-3 justify-center">
              <AppText variant="muted" style={{ fontSize: 9, lineHeight: 12 }}>
                {DAY_LABELS[dayOfWeek] ?? ''}
              </AppText>
            </View>
          ))}
        </View>

        {/* Week columns; each column stacks the 7 day-of-week rows. */}
        <View className="flex-row gap-1">
          {Array.from({ length: weekCount }, (_, week) => (
            <View key={week} className="gap-1">
              {grid.map((row) => renderCell(row[week]))}
            </View>
          ))}
        </View>
      </View>

      {/* Legend */}
      <View className="mt-2 flex-row items-center gap-1 self-end">
        <AppText variant="muted" style={{ fontSize: 10 }}>
          Less
        </AppText>
        {LEGEND_COUNTS.map((count) => (
          <View key={count} className={`${CELL_CLASS} ${intensityClass(count)}`} />
        ))}
        <AppText variant="muted" style={{ fontSize: 10 }}>
          More
        </AppText>
      </View>
    </View>
  );
}

export const ReviewHeatmap = memo(ReviewHeatmapComponent);

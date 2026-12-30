import { State } from 'ts-fsrs';

import { getDatabase } from './database';

/** Scheduled-days threshold at which a card counts as mature (Anki default: 21). */
export const MATURE_SCHEDULED_DAYS = 21;
/** Length of the daily review-activity window returned by getStats. */
export const ACTIVITY_DAYS = 30;
/** Length of the upcoming-due forecast window returned by getStats. */
export const FORECAST_DAYS = 7;

type BindParams = (string | number)[];

/** One local calendar day (YYYY-MM-DD) and something counted on it. */
export type DayCount = {
  day: string;
  count: number;
};

/** Review counts per FSRS rating (1=Again, 2=Hard, 3=Good, 4=Easy). */
export type RatingCounts = {
  again: number;
  hard: number;
  good: number;
  easy: number;
};

/** Aggregate statistics for one deck, or for all decks when no deckId is
 *  given. Day buckets use the device's local calendar, matching the dates
 *  the rest of the app displays. */
export type StatsSummary = {
  totalCards: number;
  newCount: number;
  learningCount: number;
  reviewCount: number;
  relearningCount: number;
  /** Cards whose current interval is >= MATURE_SCHEDULED_DAYS. */
  matureCount: number;
  totalReviews: number;
  /** Share of reviews graded Good or Easy (rating >= 3), 0–1.
   *  Null when there are no reviews. */
  retentionRate: number | null;
  /** Mean duration of timed reviews (duration_ms > 0), in milliseconds.
   *  0 when no review has a recorded duration. */
  averageReviewMs: number;
  ratings: RatingCounts;
  /** Last ACTIVITY_DAYS local days, oldest first, zero-filled. */
  activity: DayCount[];
  /** Next FORECAST_DAYS local days starting today, zero-filled. Overdue
   *  cards count toward today; new and suspended cards are excluded. */
  forecast: DayCount[];
};

/** Async repository interface — mirrors DB calls, so callers `await`. */
export interface StatsRepository {
  /** Aggregate stats for one deck, or all decks when deckId is omitted. */
  getStats(deckId?: string, now?: Date): Promise<StatsSummary>;
}

type CardStatsRow = {
  total: number;
  new_count: number;
  learning_count: number;
  review_count: number;
  relearning_count: number;
  mature_count: number;
};

type RevlogStatsRow = {
  total_reviews: number;
  retained_count: number;
  avg_duration_ms: number;
  again_count: number;
  hard_count: number;
  good_count: number;
  easy_count: number;
};

type DayCountRow = {
  day: string;
  count: number;
};

/** Start of the local calendar day containing `ms`, in epoch milliseconds. */
function startOfLocalDay(ms: number): number {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Local calendar day key (YYYY-MM-DD). Matches the SQLite
 *  date(<epoch-seconds>, 'unixepoch', 'localtime') buckets used below. */
function dayKey(ms: number): string {
  const date = new Date(ms);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** `days` consecutive local days starting at `fromMs`, zero-filled from `counts`. */
function fillDays(fromMs: number, days: number, counts: Map<string, number>): DayCount[] {
  const start = new Date(fromMs);
  const result: DayCount[] = [];
  for (let index = 0; index < days; index += 1) {
    const dayMs = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + index,
    ).getTime();
    const key = dayKey(dayMs);
    result.push({ day: key, count: counts.get(key) ?? 0 });
  }
  return result;
}

function toCountMap(rows: DayCountRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row.day, row.count);
  }
  return map;
}

/** SELECT ... FROM cards with an optional deck filter plus extra conditions.
 *  Always excludes soft-deleted cards. Values are always bound parameters,
 *  never interpolated. */
function cardsQuery(
  select: string,
  deckId: string | undefined,
  extraConditions: string[],
  extraParams: BindParams,
): { sql: string; params: BindParams } {
  const conditions = ['deleted_at IS NULL', ...(deckId ? ['deck_id = ?'] : []), ...extraConditions];
  const where = `WHERE ${conditions.join(' AND ')}`;
  return {
    sql: `${select} FROM cards ${where}`,
    params: [...(deckId ? [deckId] : []), ...extraParams],
  };
}

/** SELECT ... FROM revlog (joined to cards when filtering by deck) plus
 *  extra conditions. Always excludes reviews on soft-deleted cards.
 *  Values are always bound parameters. */
function revlogQuery(
  select: string,
  deckId: string | undefined,
  extraConditions: string[],
  extraParams: BindParams,
): { sql: string; params: BindParams } {
  const join = deckId ? 'JOIN cards c ON c.id = r.card_id' : '';
  const conditions = [
    ...(deckId ? ['c.deck_id = ?', 'c.deleted_at IS NULL'] : []),
    ...extraConditions,
  ];
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return {
    sql: `${select} FROM revlog r ${join} ${where}`,
    params: [...(deckId ? [deckId] : []), ...extraParams],
  };
}

const CARD_STATS_SELECT = `
SELECT
  COUNT(*) AS total,
  COALESCE(SUM(CASE WHEN state = ? THEN 1 ELSE 0 END), 0) AS new_count,
  COALESCE(SUM(CASE WHEN state = ? THEN 1 ELSE 0 END), 0) AS learning_count,
  COALESCE(SUM(CASE WHEN state = ? THEN 1 ELSE 0 END), 0) AS review_count,
  COALESCE(SUM(CASE WHEN state = ? THEN 1 ELSE 0 END), 0) AS relearning_count,
  COALESCE(SUM(CASE WHEN scheduled_days >= ? THEN 1 ELSE 0 END), 0) AS mature_count
`;

const REVLOG_STATS_SELECT = `
SELECT
  COUNT(*) AS total_reviews,
  COALESCE(SUM(CASE WHEN r.rating >= 3 THEN 1 ELSE 0 END), 0) AS retained_count,
  COALESCE(AVG(CASE WHEN r.duration_ms > 0 THEN r.duration_ms END), 0) AS avg_duration_ms,
  COALESCE(SUM(CASE WHEN r.rating = 1 THEN 1 ELSE 0 END), 0) AS again_count,
  COALESCE(SUM(CASE WHEN r.rating = 2 THEN 1 ELSE 0 END), 0) AS hard_count,
  COALESCE(SUM(CASE WHEN r.rating = 3 THEN 1 ELSE 0 END), 0) AS good_count,
  COALESCE(SUM(CASE WHEN r.rating = 4 THEN 1 ELSE 0 END), 0) AS easy_count
`;

const ACTIVITY_SELECT = `
SELECT date(r.reviewed_at / 1000, 'unixepoch', 'localtime') AS day, COUNT(*) AS count
`;

const FORECAST_SELECT = `
SELECT
  CASE WHEN due < ? THEN ? ELSE date(due / 1000, 'unixepoch', 'localtime') END AS day,
  COUNT(*) AS count
`;

class SQLiteStatsRepository implements StatsRepository {
  async getStats(deckId?: string, now: Date = new Date()): Promise<StatsSummary> {
    const db = await getDatabase();
    const todayStart = startOfLocalDay(now.getTime());
    const today = new Date(todayStart);

    const cardQuery = cardsQuery(CARD_STATS_SELECT, deckId, [], []);
    const cardRow = await db.getFirstAsync<CardStatsRow>(cardQuery.sql, [
      State.New,
      State.Learning,
      State.Review,
      State.Relearning,
      MATURE_SCHEDULED_DAYS,
      ...cardQuery.params,
    ]);

    const revlogStatsQuery = revlogQuery(REVLOG_STATS_SELECT, deckId, [], []);
    const revlogRow = await db.getFirstAsync<RevlogStatsRow>(
      revlogStatsQuery.sql,
      revlogStatsQuery.params,
    );

    const activityStart = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - (ACTIVITY_DAYS - 1),
    ).getTime();
    const activityQuery = revlogQuery(
      ACTIVITY_SELECT,
      deckId,
      ['r.reviewed_at >= ?'],
      [activityStart],
    );
    const activityRows = await db.getAllAsync<DayCountRow>(
      `${activityQuery.sql} GROUP BY day ORDER BY day ASC`,
      activityQuery.params,
    );

    const forecastEnd = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + FORECAST_DAYS,
    ).getTime();
    const forecastQuery = cardsQuery(
      FORECAST_SELECT,
      deckId,
      ['state != ?', 'suspended = 0', 'due < ?'],
      [State.New, forecastEnd],
    );
    const forecastRows = await db.getAllAsync<DayCountRow>(
      `${forecastQuery.sql} GROUP BY day ORDER BY day ASC`,
      [todayStart, dayKey(todayStart), ...forecastQuery.params],
    );

    const totalReviews = revlogRow?.total_reviews ?? 0;
    const retainedCount = revlogRow?.retained_count ?? 0;

    return {
      totalCards: cardRow?.total ?? 0,
      newCount: cardRow?.new_count ?? 0,
      learningCount: cardRow?.learning_count ?? 0,
      reviewCount: cardRow?.review_count ?? 0,
      relearningCount: cardRow?.relearning_count ?? 0,
      matureCount: cardRow?.mature_count ?? 0,
      totalReviews,
      retentionRate: totalReviews > 0 ? retainedCount / totalReviews : null,
      averageReviewMs: revlogRow?.avg_duration_ms ?? 0,
      ratings: {
        again: revlogRow?.again_count ?? 0,
        hard: revlogRow?.hard_count ?? 0,
        good: revlogRow?.good_count ?? 0,
        easy: revlogRow?.easy_count ?? 0,
      },
      activity: fillDays(activityStart, ACTIVITY_DAYS, toCountMap(activityRows)),
      forecast: fillDays(todayStart, FORECAST_DAYS, toCountMap(forecastRows)),
    };
  }
}

export const statsRepository: StatsRepository = new SQLiteStatsRepository();

const DAY_MS = 24 * 60 * 60 * 1000
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Longest bill-date range one backfill may cover. */
export const MAX_SALES_BACKFILL_DAYS = 400
/** Default backfill: this many days ending yesterday (India time). */
export const DEFAULT_SALES_BACKFILL_DAYS = 180
/** Bill dates the nightly resync re-pulls, ending yesterday. */
export const SALES_RESYNC_DAYS = 3

/** The India-time calendar date of `now` plus `offsetDays`, as `YYYY-MM-DD`. */
export function istDate(now: Date, offsetDays = 0): string {
  return new Date(now.getTime() + IST_OFFSET_MS + offsetDays * DAY_MS)
    .toISOString()
    .slice(0, 10)
}

export const isValidDate = (value: string): boolean =>
  DATE.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value

export function addDays(date: string, days: number): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10)
}

/** Every date from `from` to `to`, inclusive, oldest first. */
export function dateRange(from: string, to: string): string[] {
  const dates: string[] = []
  for (let date = from; date <= to; date = addDays(date, 1)) {
    dates.push(date)
  }
  return dates
}

export type SalesBackfillRange = { from_date: string; to_date: string }

/**
 * The backfill range to run: the requested one, or the default 180 days
 * ending yesterday. Throws with a message for people on a bad range.
 */
export function resolveSalesBackfillRange(
  requested: Partial<SalesBackfillRange>,
  now: Date
): SalesBackfillRange {
  const today = istDate(now)
  const to = requested.to_date ?? istDate(now, -1)
  const from = requested.from_date ?? addDays(to, -(DEFAULT_SALES_BACKFILL_DAYS - 1))
  if (!isValidDate(from) || !isValidDate(to)) {
    throw new Error("Dates must be valid and written as YYYY-MM-DD.")
  }
  if (from > to) {
    throw new Error("The start date must be on or before the end date.")
  }
  if (to > today) {
    throw new Error("The end date can't be in the future.")
  }
  if (dateRange(from, to).length > MAX_SALES_BACKFILL_DAYS) {
    throw new Error(`A backfill can cover at most ${MAX_SALES_BACKFILL_DAYS} days.`)
  }
  return { from_date: from, to_date: to }
}

/**
 * Backfill progress cursor: `<from>:<to>:<last completed date>`. Progress only
 * resumes for the same range; another range starts over.
 */
export const backfillCursor = (range: SalesBackfillRange, done: string) =>
  `${range.from_date}:${range.to_date}:${done}`

export function backfillResumeAfter(
  cursor: string | null | undefined,
  range: SalesBackfillRange
): string | null {
  if (!cursor) {
    return null
  }
  const [from, to, done] = cursor.split(":")
  return from === range.from_date && to === range.to_date && done && isValidDate(done)
    ? done
    : null
}

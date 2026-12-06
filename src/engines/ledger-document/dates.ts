/** How a date with slashes or dots is ordered. Year-first dates are always read as such. */
export type DateOrder = 'ymd' | 'dmy' | 'mdy';

function valid(year: number, month: number, day: number): boolean {
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function iso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Reads a calendar date as YYYY-MM-DD, or null. Year-first dates (2026-11-03,
 * 2026/11/03) are read in any order setting; day-first and month-first dates
 * with a four-digit year follow `order`. Never hands text to `Date`, which
 * reads loose formats differently in each browser.
 */
export function parseDate(text: string, order: DateOrder = 'ymd'): string | null {
  const trimmed = text.trim();
  const yearFirst = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(trimmed);
  if (yearFirst) {
    const [year, month, day] = yearFirst.slice(1).map(Number) as [number, number, number];
    return valid(year, month, day) ? iso(year, month, day) : null;
  }
  const yearLast = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(trimmed);
  if (!yearLast || order === 'ymd') return null;
  const [first, second, year] = yearLast.slice(1).map(Number) as [number, number, number];
  const [day, month] = order === 'dmy' ? [first, second] : [second, first];
  return valid(year, month, day) ? iso(year, month, day) : null;
}

/** The date `days` after a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return iso(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

/** Today in the person's own time zone, as YYYY-MM-DD. */
export function localDate(now: Date): string {
  return iso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

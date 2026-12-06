/*
 * RFC 5322 dates ("Tue, 3 Nov 2026 09:12:44 +0100 (CET)"), read by hand.
 * Handing such a string to `new Date` works in some browsers and not in
 * others, so the fields are taken apart here and the instant built with
 * Date.UTC, which behaves the same everywhere.
 */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Offsets in minutes for the zone names RFC 5322 still allows. */
const ZONES: Record<string, number> = {
  ut: 0,
  utc: 0,
  gmt: 0,
  z: 0,
  est: -300,
  edt: -240,
  cst: -360,
  cdt: -300,
  mst: -420,
  mdt: -360,
  pst: -480,
  pdt: -420,
};

const PATTERN =
  /^(?:[a-z]{3,9},?\s+)?(\d{1,2})[\s-]+([a-z]{3,9})\.?[\s-]+(\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*([+-]\d{4}|[a-z]{1,5})?$/i;

/**
 * The instant an email date names, as an ISO 8601 string in UTC, or null when
 * the text is not a date. Comments in parentheses are ignored, two-digit years
 * follow RFC 5322 (00–49 is 2000–2049), a missing or unknown zone is read as
 * UTC, and an ISO 8601 date with a zone is accepted as well.
 */
export function parseEmailDate(text: string | null | undefined): string | null {
  if (!text) return null;
  const clean = text
    .replace(/\([^()]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(clean)) {
    const time = Date.parse(clean);
    return Number.isNaN(time) ? null : new Date(time).toISOString();
  }
  const match = PATTERN.exec(clean);
  if (!match) return null;
  const [, dayText, monthText, yearText, hourText, minuteText, secondText, zoneText] = match;
  const month = MONTHS.indexOf((monthText ?? '').slice(0, 3).toLowerCase());
  if (month < 0) return null;
  let year = Number(yearText);
  if ((yearText ?? '').length === 2) year += year < 50 ? 2000 : 1900;
  else if ((yearText ?? '').length === 3) year += 1900;
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText ?? 0);
  if (hour > 23 || minute > 59 || second > 60) return null;
  let offset = 0;
  if (zoneText && /^[+-]\d{4}$/.test(zoneText)) {
    const sign = zoneText.startsWith('-') ? -1 : 1;
    const hours = Number(zoneText.slice(1, 3));
    const minutes = Number(zoneText.slice(3, 5));
    if (minutes > 59) return null;
    offset = sign * (hours * 60 + minutes);
  } else if (zoneText) {
    offset = ZONES[zoneText.toLowerCase()] ?? 0;
  }
  const local = Date.UTC(year, month, day, hour, minute, Math.min(second, 59));
  const check = new Date(local);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month ||
    check.getUTCDate() !== day
  )
    return null;
  return new Date(local - offset * 60_000).toISOString();
}

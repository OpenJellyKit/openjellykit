import {
  DAY_MS,
  daylightSaving,
  daysBetween,
  formatDate,
  formatDifference,
  formatOffset,
  isValidZone,
  offsetMs,
  formatTime,
  wallTime,
  zoneCity,
  zoneNames,
  type ClockChange,
  type WallTime,
} from '@/engines/time-zones';
import { s } from './strings';

export const MAX_CLOCKS = 24;
/** Daytime runs from this hour up to (not including) NIGHT_FROM, local time. */
export const DAY_FROM = 6;
export const NIGHT_FROM = 18;

/**
 * The zones in a stored list, in order, without repeats, unknown names or
 * anything past the cap. A hand-edited address cannot break the page.
 */
export function parseZoneList(text: string): string[] {
  const zones: string[] = [];
  for (const part of text.split(',')) {
    const zone = part.trim();
    if (zones.length >= MAX_CLOCKS) break;
    if (zone && !zones.includes(zone) && isValidZone(zone)) zones.push(zone);
  }
  return zones;
}

export function serializeZoneList(zones: readonly string[]): string {
  return zones.join(',');
}

export type AddResult = { zones: string[]; refusal?: string };

export function addZone(zones: readonly string[], zone: string): AddResult {
  if (zones.includes(zone)) return { zones: [...zones], refusal: s.already(zoneCity(zone)) };
  if (zones.length >= MAX_CLOCKS) return { zones: [...zones], refusal: s.full(MAX_CLOCKS) };
  if (!isValidZone(zone)) return { zones: [...zones] };
  return { zones: [...zones, zone] };
}

export function removeZone(zones: readonly string[], zone: string): string[] {
  return zones.filter((entry) => entry !== zone);
}

export type ClockFace = {
  zone: string;
  city: string;
  time: string;
  date: string;
  offset: string;
  /** Relative to the viewer's own clock. */
  difference: string;
  relation: string;
  daytime: boolean;
};

const pad = (value: number) => String(value).padStart(2, '0');

function dayAndDate(wall: WallTime): string {
  return s.date(s.weekdays.split(' ')[wall.weekday] ?? '', formatDate(wall));
}

export function clockFace(zone: string, now: number, viewerZone: string): ClockFace {
  const wall = wallTime(zone, now);
  const mine = wallTime(viewerZone, now);
  const shift = daysBetween(mine, wall);
  const difference = offsetMs(zone, now) - offsetMs(viewerZone, now);
  return {
    zone,
    city: zoneCity(zone),
    time: `${pad(wall.hour)}:${pad(wall.minute)}:${pad(wall.second)}`,
    date: dayAndDate(wall),
    offset: formatOffset(offsetMs(zone, now)),
    difference: difference === 0 ? s.same : s.ahead(formatDifference(difference)),
    relation: shift > 0 ? s.tomorrow : shift < 0 ? s.yesterday : s.today,
    daytime: wall.hour >= DAY_FROM && wall.hour < NIGHT_FROM,
  };
}

export type ZoneSeason = {
  /**
   * The name of the time kept now, as the browser gives it: "CDT (Central
   * Daylight Time)", or the long name alone where the browser has only an
   * offset for the short one. Absent when it has neither; `daylight` then says
   * in words which time is kept.
   */
  name?: string;
  /** Daylight saving in a sentence: in force or not, and the next change. */
  daylight: string;
  /** The instant after which this description no longer holds. */
  until: number;
};

/** "1 h", "30 min", "1 h 30 min": the size of a change of offset, without a sign. */
export function changeAmount(change: ClockChange): string {
  const total = Math.round(Math.abs(change.offsetAfter - change.offsetBefore) / 60_000);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (minutes === 0) return s.hours(hours);
  return hours === 0 ? s.minutes(minutes) : s.hoursMinutes(hours, minutes);
}

/** The name in force in `zone` at `now`, and when its clocks next change. */
export function zoneSeason(zone: string, now: number): ZoneSeason {
  const names = zoneNames(zone, now);
  const dst = daylightSaving(zone, now);
  const name =
    names.short && names.long
      ? s.nameWithLong(names.short, names.long)
      : (names.long ?? names.short);
  const next = dst.next;
  // Whatever happens, look again within a day: the year-long window moves on.
  const until = Math.min(next?.instant ?? Infinity, now + DAY_MS);
  let daylight = s.noDaylightSaving;
  if (next) {
    const date = dayAndDate(next.before);
    const time = formatTime(next.before);
    if (dst.inEffect) daylight = s.daylightUntil(date, time, changeAmount(next));
    else if (dst.observed) daylight = s.standardUntil(date, time, changeAmount(next));
    else daylight = s.offsetChange(formatOffset(next.offsetAfter), date, time);
  }
  return { ...(name ? { name } : {}), daylight, until };
}

/**
 * `zoneSeason`, remembered per zone until it stops holding, so a clock that
 * ticks every second searches for the next change about once a day.
 */
export function createSeasonCache(compute: typeof zoneSeason = zoneSeason) {
  const cache = new Map<string, { from: number; season: ZoneSeason }>();
  return (zone: string, now: number): ZoneSeason => {
    const hit = cache.get(zone);
    if (hit && now >= hit.from && now < hit.season.until) return hit.season;
    const season = compute(zone, now);
    cache.set(zone, { from: now, season });
    return season;
  };
}

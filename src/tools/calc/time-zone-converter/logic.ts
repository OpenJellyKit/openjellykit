import {
  daysBetween,
  formatDate,
  formatDifference,
  formatOffset,
  formatTime,
  offsetMs,
  parseDate,
  parseTime,
  utcMs,
  wallTime,
  wallToInstant,
  zoneCity,
  zoneLabel,
  type CalendarDate,
  type WallTime,
} from '@/engines/time-zones';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

const HOUR = 3_600_000;

function weekdayName(index: number): string {
  return s.weekdays.split(' ')[index] ?? '';
}

function describe(wall: WallTime): string {
  return s.dateTime(weekdayName(wall.weekday), formatDate(wall), formatTime(wall));
}

/** True when the zone observes daylight saving time and it is in effect at `instant`. */
export function inDaylightSaving(zone: string, instant: number): boolean {
  const year = wallTime(zone, instant).year;
  const january = offsetMs(zone, utcMs(year, 1, 1));
  const july = offsetMs(zone, utcMs(year, 7, 1));
  if (january === july) return false;
  return offsetMs(zone, instant) === Math.max(january, july);
}

/** The date and time a clock in `zone` shows now, as the form wants them. */
export function nowIn(zone: string, now: number): { date: string; time: string } {
  const wall = wallTime(zone, now);
  return { date: formatDate(wall), time: formatTime(wall) };
}

function nextDate(date: CalendarDate): CalendarDate {
  const next = new Date(utcMs(date.year, date.month, date.day + 1));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

function isWorking(wall: WallTime, start: number, end: number): boolean {
  const hour = wall.hour + wall.minute / 60;
  return wall.weekday >= 1 && wall.weekday <= 5 && hour >= start && hour < end;
}

export type PlannerRow = { cells: string[]; working: number };

/** One row per hour of `date` in the source zone (23 or 25 on clock-change days). */
export function meetingPlanner(
  from: string,
  targets: string[],
  date: CalendarDate,
  workStart: number,
  workEnd: number,
): PlannerRow[] {
  const midnight = { hour: 0, minute: 0 };
  const start = wallToInstant(from, date, midnight).instant;
  const end = wallToInstant(from, nextDate(date), midnight).instant;
  const hours = Math.round((end - start) / HOUR);
  const zones = [from, ...targets];
  const rows: PlannerRow[] = [];
  for (let index = 0; index < hours; index++) {
    const instant = start + index * HOUR;
    let working = 0;
    const cells = zones.map((zone) => {
      const wall = wallTime(zone, instant);
      if (isWorking(wall, workStart, workEnd)) working++;
      const shift = daysBetween(date, wall);
      const time = formatTime(wall);
      return shift > 0 ? s.nextDay(time) : shift < 0 ? s.previousDay(time) : time;
    });
    rows.push({ cells, working });
  }
  return rows;
}

function workingLabel(count: number, total: number): string {
  if (count === 0) return s.nobodyWorking;
  if (count === total) return s.allWorking;
  return s.someWorking(count, total);
}

export function convert(options: Options): Readout {
  const date = parseDate(options.date);
  const time = parseTime(options.time);
  if (!(options.workEnd > options.workStart)) throw new ToolError(s.workRange);
  const from = options.from;
  const targets = [options.to1, options.to2, options.to3].filter((zone) => zone !== 'none');
  const resolved = wallToInstant(from, date, time);
  const instant = resolved.instant;
  const fromOffset = offsetMs(from, instant);

  const dstLabel = (zone: string) => (inDaylightSaving(zone, instant) ? s.daylightSaving : '');
  const rows: ReadoutRow[] = [
    {
      label: zoneLabel(from),
      value: describe(wallTime(from, instant)),
      hint: s.fromZoneHint(formatOffset(fromOffset), dstLabel(from)),
    },
    ...targets.map((zone) => {
      const offset = offsetMs(zone, instant);
      const difference = offset - fromOffset;
      return {
        label: zoneLabel(zone),
        value: describe(wallTime(zone, instant)),
        copy: true,
        hint: s.zoneHint(
          formatOffset(offset),
          difference === 0 ? s.sameAsFrom : s.aheadOf(formatDifference(difference)),
          dstLabel(zone),
        ),
      };
    }),
  ];

  const asked = s.inCity(formatTime(time), zoneCity(from));
  const others = targets.map((zone) =>
    s.inCity(formatTime(wallTime(zone, instant)), zoneCity(zone)),
  );
  const summaryText =
    resolved.kind === 'gap'
      ? s.gap(formatTime(time), formatTime(wallTime(from, instant)), zoneCity(from))
      : resolved.kind === 'ambiguous'
        ? s.ambiguous(formatTime(time), zoneCity(from))
        : s.summary(formatTime(time), zoneCity(from), s.joinList(others));

  const planner = meetingPlanner(from, targets, date, options.workStart, options.workEnd);
  const total = targets.length + 1;
  const hourLabel = (hour: number) => {
    const minutes = Math.round(hour * 60);
    return formatTime({ hour: Math.floor(minutes / 60), minute: minutes % 60 });
  };

  return {
    summary: {
      tone: resolved.kind === 'exact' ? 'ok' : 'warn',
      text: targets.length === 0 && resolved.kind === 'exact' ? asked : summaryText,
    },
    sections: [
      { kind: 'rows', rows },
      {
        kind: 'table',
        title: s.plannerTitle,
        columns: [...[from, ...targets].map(zoneCity), s.overlap],
        rows: planner.map((row) => [...row.cells, workingLabel(row.working, total)]),
      },
      {
        kind: 'note',
        tone: 'info',
        text: s.plannerNote(hourLabel(options.workStart), hourLabel(options.workEnd)),
      },
    ],
  };
}

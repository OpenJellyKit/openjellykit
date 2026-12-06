import {
  daysBetween,
  formatDate,
  formatTime,
  parseDate,
  parseTime,
  wallTime,
  wallToInstant,
  zoneCity,
  type Resolved,
} from '@/engines/time-zones';
import { splitDuration, type DurationParts } from '@/engines/timer-clock';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type Target = Resolved & { zone: string };

/** The moment the event happens. `viewerZone` stands in for "each viewer's own time". */
export function resolveTarget(options: Options, viewerZone: string): Target {
  const date = parseDate(options.date);
  const time = parseTime(options.time);
  const zone = options.zone === 'local' ? viewerZone : options.zone;
  return { ...wallToInstant(zone, date, time), zone };
}

function describe(zone: string, instant: number): string {
  const wall = wallTime(zone, instant);
  return s.dateTime(
    s.weekdays.split(' ')[wall.weekday] ?? '',
    formatDate(wall),
    formatTime(wall),
    zoneCity(zone),
  );
}

export function eventName(options: Options): string {
  return options.name.trim();
}

export function eventReadout(options: Options, viewerZone: string): Readout {
  const target = resolveTarget(options, viewerZone);
  const asked = formatTime(parseTime(options.time));
  const notes: ReadoutSection[] = [];
  if (target.kind === 'gap') {
    notes.push({
      kind: 'note',
      tone: 'warn',
      text: s.gap(asked, formatTime(wallTime(target.zone, target.instant))),
    });
  } else if (target.kind === 'ambiguous') {
    notes.push({ kind: 'note', tone: 'warn', text: s.ambiguous(asked) });
  }
  const rows = [{ label: s.target, value: describe(target.zone, target.instant) }];
  if (target.zone !== viewerZone) {
    rows.push({ label: s.inYourTime, value: describe(viewerZone, target.instant) });
  }
  return {
    sections: [{ kind: 'rows', rows }, ...notes, { kind: 'note', tone: 'info', text: s.shareNote }],
  };
}

export type CountdownView = { past: boolean; parts: DurationParts; calendarDays: number };

/** What the live display shows at `now`. Whole seconds, so it never jumps backwards. */
export function countdownView(target: Target, now: number, viewerZone: string): CountdownView {
  const difference = target.instant - now;
  const past = difference <= 0;
  // Before the moment, round up: 0.4 s left still shows 1 second to go.
  const seconds = past ? Math.floor(-difference / 1000) : Math.ceil(difference / 1000);
  const calendarDays = Math.abs(
    daysBetween(wallTime(viewerZone, now), wallTime(viewerZone, target.instant)),
  );
  return { past, parts: splitDuration(seconds * 1000), calendarDays };
}

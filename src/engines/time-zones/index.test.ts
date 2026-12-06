import { describe, expect, it } from 'vitest';
import {
  daysBetween,
  formatDate,
  formatDifference,
  formatOffset,
  formatTime,
  isValidZone,
  localZone,
  offsetMs,
  parseDate,
  parseTime,
  supportedZones,
  utcMs,
  wallTime,
  wallToInstant,
  zoneCity,
  zoneLabel,
} from './index';

const H = 3_600_000;

describe('offsets', () => {
  it('knows New York in winter and summer', () => {
    expect(offsetMs('America/New_York', Date.UTC(2026, 0, 15, 12))).toBe(-5 * H);
    expect(offsetMs('America/New_York', Date.UTC(2026, 6, 15, 12))).toBe(-4 * H);
  });

  it('handles half and quarter hour zones', () => {
    expect(offsetMs('Asia/Kolkata', Date.UTC(2026, 3, 1))).toBe(5.5 * H);
    expect(offsetMs('Asia/Kathmandu', Date.UTC(2026, 3, 1))).toBe(5.75 * H);
    expect(offsetMs('UTC', Date.UTC(2026, 3, 1))).toBe(0);
  });

  it('ignores milliseconds in the instant', () => {
    expect(offsetMs('Europe/Berlin', Date.UTC(2026, 0, 1) + 999)).toBe(H);
  });

  it('reads wall time and weekday', () => {
    // 2026-03-08 is a Sunday.
    const wall = wallTime('Asia/Tokyo', Date.UTC(2026, 2, 7, 15, 30, 5));
    expect(wall).toEqual({
      year: 2026,
      month: 3,
      day: 8,
      hour: 0,
      minute: 30,
      second: 5,
      weekday: 0,
    });
  });
});

describe('wall time to instant', () => {
  it('converts an ordinary time', () => {
    const result = wallToInstant(
      'Europe/London',
      { year: 2026, month: 7, day: 1 },
      { hour: 9, minute: 0 },
    );
    expect(result).toEqual({ instant: Date.UTC(2026, 6, 1, 8), kind: 'exact' });
  });

  it('moves a time skipped by spring forward to when it would have been', () => {
    // New York jumps from 02:00 to 03:00 on 2026-03-08.
    const result = wallToInstant(
      'America/New_York',
      { year: 2026, month: 3, day: 8 },
      { hour: 2, minute: 30 },
    );
    expect(result.kind).toBe('gap');
    expect(result.instant).toBe(Date.UTC(2026, 2, 8, 7, 30));
    expect(wallTime('America/New_York', result.instant).hour).toBe(3);
  });

  it('reports both moments of a time repeated by fall back', () => {
    // New York repeats 01:00 to 02:00 on 2026-11-01.
    const result = wallToInstant(
      'America/New_York',
      { year: 2026, month: 11, day: 1 },
      { hour: 1, minute: 30 },
    );
    expect(result).toEqual({
      instant: Date.UTC(2026, 10, 1, 5, 30),
      kind: 'ambiguous',
      later: Date.UTC(2026, 10, 1, 6, 30),
    });
  });

  it('handles the date line and early years', () => {
    const kiritimati = wallToInstant(
      'Pacific/Kiritimati',
      { year: 2026, month: 1, day: 1 },
      { hour: 0, minute: 0 },
    );
    expect(kiritimati.instant).toBe(Date.UTC(2025, 11, 31, 10));
    const early = wallToInstant('UTC', { year: 1000, month: 1, day: 1 }, { hour: 0, minute: 0 });
    expect(new Date(early.instant).getUTCFullYear()).toBe(1000);
  });
});

describe('formatting', () => {
  it('formats offsets', () => {
    expect(formatOffset(5.5 * H)).toBe('UTC+05:30');
    expect(formatOffset(-3 * H)).toBe('UTC−03:00');
    expect(formatOffset(0)).toBe('UTC');
    expect(formatOffset(-(4 * H + 56 * 60_000 + 2_000))).toBe('UTC−04:56');
  });

  it('formats differences', () => {
    expect(formatDifference(9 * H)).toBe('+9 h');
    expect(formatDifference(-5.5 * H)).toBe('−5:30 h');
    expect(formatDifference(0)).toBe('0 h');
  });

  it('names places from zone ids', () => {
    expect(zoneCity('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
    expect(zoneCity('UTC')).toBe('UTC');
    expect(zoneLabel('America/New_York')).toBe('New York (America)');
    expect(zoneLabel('UTC')).toBe('UTC');
  });

  it('pads dates and times', () => {
    expect(formatDate({ year: 1000, month: 2, day: 3 })).toBe('1000-02-03');
    expect(formatTime({ hour: 9, minute: 5 })).toBe('09:05');
  });
});

describe('parsing', () => {
  it('reads dates', () => {
    expect(parseDate(' 2026-07-01 ')).toEqual({ year: 2026, month: 7, day: 1 });
    expect(parseDate('2024/2/29')).toEqual({ year: 2024, month: 2, day: 29 });
  });

  it('refuses impossible and malformed dates with a reason', () => {
    expect(() => parseDate('')).toThrow('Enter a date.');
    expect(() => parseDate('2025-02-29')).toThrow('2025-02-29 is not a day in the calendar.');
    expect(() => parseDate('2026-13-01')).toThrow('not a day in the calendar');
    expect(() => parseDate('1 July')).toThrow('“1 July” is not a date.');
    expect(() => parseDate('0999-01-01')).toThrow('Use a year from 1000 to 9999.');
    expect(() => parseDate('２０２６-07-01')).toThrow('is not a date');
  });

  it('reads times', () => {
    expect(parseTime('14:30')).toEqual({ hour: 14, minute: 30 });
    expect(parseTime('9:05')).toEqual({ hour: 9, minute: 5 });
    expect(parseTime('0930')).toEqual({ hour: 9, minute: 30 });
  });

  it('refuses impossible times', () => {
    expect(() => parseTime(' ')).toThrow('Enter a time.');
    expect(() => parseTime('24:00')).toThrow('“24:00” is not a time of day.');
    expect(() => parseTime('12:60')).toThrow('is not a time of day');
    expect(() => parseTime('noon')).toThrow('is not a time of day');
  });

  it('counts days between dates', () => {
    expect(daysBetween({ year: 2024, month: 1, day: 1 }, { year: 2025, month: 1, day: 1 })).toBe(
      366,
    );
    expect(daysBetween({ year: 2026, month: 3, day: 2 }, { year: 2026, month: 3, day: 1 })).toBe(
      -1,
    );
  });
});

describe('zones', () => {
  it('validates zone names', () => {
    expect(isValidZone('Europe/Paris')).toBe(true);
    expect(isValidZone('Mars/Olympus_Mons')).toBe(false);
    expect(isValidZone('')).toBe(false);
    expect(isValidZone('__proto__')).toBe(false);
  });

  it('lists zones with UTC first and no duplicates', () => {
    const zones = supportedZones();
    expect(zones[0]).toBe('UTC');
    expect(zones).toContain('Asia/Tokyo');
    expect(new Set(zones).size).toBe(zones.length);
    expect(zones).toContain(localZone());
  });

  it('builds UTC milliseconds for two-digit years correctly', () => {
    expect(new Date(utcMs(50, 1, 1)).getUTCFullYear()).toBe(50);
  });
});

describe('review probes', () => {
  it('resolves gaps, repeats and odd offsets against known answers', async () => {
    const tz = await import('./index');
    // New York 2026-03-08 02:30 does not exist; 2026-11-01 01:30 happens twice.
    const gap = tz.wallToInstant(
      'America/New_York',
      { year: 2026, month: 3, day: 8 },
      { hour: 2, minute: 30 },
    );
    expect(gap.kind).toBe('gap');
    expect(new Date(gap.instant).toISOString()).toBe('2026-03-08T07:30:00.000Z');
    const twice = tz.wallToInstant(
      'America/New_York',
      { year: 2026, month: 11, day: 1 },
      { hour: 1, minute: 30 },
    );
    expect(twice.kind).toBe('ambiguous');
    expect(new Date(twice.instant).toISOString()).toBe('2026-11-01T05:30:00.000Z');
    expect(new Date(twice.later ?? 0).toISOString()).toBe('2026-11-01T06:30:00.000Z');
    // Kathmandu +05:45, Chatham +13:45 in southern summer, Lord Howe half-hour DST.
    expect(tz.formatOffset(tz.offsetMs('Asia/Kathmandu', Date.UTC(2026, 0, 1)))).toBe('UTC+05:45');
    expect(tz.formatOffset(tz.offsetMs('Pacific/Chatham', Date.UTC(2026, 0, 1)))).toBe('UTC+13:45');
    expect(tz.formatOffset(tz.offsetMs('Australia/Lord_Howe', Date.UTC(2026, 6, 1)))).toBe(
      'UTC+10:30',
    );
    // Apia skipped 30 December 2011 entirely.
    const apia = tz.wallTime('Pacific/Apia', Date.UTC(2011, 11, 30, 10));
    expect([apia.year, apia.month, apia.day]).toEqual([2011, 12, 31]);
  });

  it('refuses hostile names and dates', async () => {
    const tz = await import('./index');
    expect(tz.isValidZone('Not/AZone')).toBe(false);
    expect(tz.isValidZone('Europe/London\u0000')).toBe(false);
    expect(() => tz.parseDate('２０２６-01-01')).toThrow();
    expect(() => tz.parseDate('2026-02-29')).toThrow();
    expect(() => tz.parseDate('2026-13-01')).toThrow();
    expect(() => tz.parseTime('24:00')).toThrow();
    expect(() => tz.parseTime('9'.repeat(10_000))).toThrow();
    expect(tz.parseDate('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
  });
});

describe('clock changes', () => {
  const iso = (instant: number | undefined) =>
    instant === undefined ? undefined : new Date(instant).toISOString();
  const M = 60_000;

  it('finds the next US change in summer and in winter', async () => {
    const tz = await import('./index');
    // Second Sunday in March and first Sunday in November, at 02:00 local time.
    const fall = tz.nextClockChange('America/Chicago', Date.UTC(2026, 6, 1));
    expect(iso(fall?.instant)).toBe('2026-11-01T07:00:00.000Z');
    expect(fall).toMatchObject({ offsetBefore: -5 * H, offsetAfter: -6 * H });
    expect(fall && [tz.formatDate(fall.before), tz.formatTime(fall.before)]).toEqual([
      '2026-11-01',
      '02:00',
    ]);
    expect(fall && tz.formatTime(fall.after)).toBe('01:00');
    expect(fall?.before.weekday).toBe(0);
    const spring = tz.nextClockChange('America/Chicago', Date.UTC(2026, 11, 5));
    expect(iso(spring?.instant)).toBe('2027-03-14T08:00:00.000Z');
    expect(spring && [tz.formatTime(spring.before), tz.formatTime(spring.after)]).toEqual([
      '02:00',
      '03:00',
    ]);
    expect(iso(tz.nextClockChange('America/New_York', Date.UTC(2026, 0, 1))?.instant)).toBe(
      '2026-03-08T07:00:00.000Z',
    );
    expect(iso(tz.nextClockChange('America/Los_Angeles', Date.UTC(2026, 6, 1))?.instant)).toBe(
      '2026-11-01T09:00:00.000Z',
    );
  });

  it('counts "next" strictly after the instant and "previous" at or before it', async () => {
    const tz = await import('./index');
    const change = Date.UTC(2026, 2, 8, 7);
    expect(tz.previousClockChange('America/New_York', change)?.instant).toBe(change);
    expect(iso(tz.nextClockChange('America/New_York', change)?.instant)).toBe(
      '2026-11-01T06:00:00.000Z',
    );
    expect(tz.nextClockChange('America/New_York', change - 1)?.instant).toBe(change);
    expect(tz.previousClockChange('America/New_York', change - 1)?.instant).toBe(
      Date.UTC(2025, 10, 2, 6),
    );
  });

  it('works for the southern hemisphere', async () => {
    const tz = await import('./index');
    // Sydney: forward on the first Sunday in October, back on the first Sunday in April.
    const now = Date.UTC(2026, 11, 5);
    const next = tz.nextClockChange('Australia/Sydney', now);
    expect(iso(next?.instant)).toBe('2027-04-03T16:00:00.000Z');
    expect(next && [tz.formatDate(next.before), tz.formatTime(next.before)]).toEqual([
      '2027-04-04',
      '03:00',
    ]);
    expect(iso(tz.previousClockChange('Australia/Sydney', now)?.instant)).toBe(
      '2026-10-03T16:00:00.000Z',
    );
    expect(tz.daylightSaving('Australia/Sydney', now)).toMatchObject({
      observed: true,
      inEffect: true,
      offset: 11 * H,
      standardOffset: 10 * H,
    });
    expect(tz.daylightSaving('Australia/Sydney', Date.UTC(2026, 6, 1))).toMatchObject({
      observed: true,
      inEffect: false,
      standardOffset: 10 * H,
    });
  });

  it('handles half-hour and 45-minute offsets and a half-hour change', async () => {
    const tz = await import('./index');
    const now = Date.UTC(2026, 11, 5);
    const lordHowe = tz.nextClockChange('Australia/Lord_Howe', now);
    expect(iso(lordHowe?.instant)).toBe('2027-04-03T15:00:00.000Z');
    expect(lordHowe && lordHowe.offsetAfter - lordHowe.offsetBefore).toBe(-30 * M);
    expect(lordHowe && [tz.formatTime(lordHowe.before), tz.formatTime(lordHowe.after)]).toEqual([
      '02:00',
      '01:30',
    ]);
    const chatham = tz.nextClockChange('Pacific/Chatham', now);
    expect(iso(chatham?.instant)).toBe('2027-04-03T14:00:00.000Z');
    expect(chatham && [tz.formatTime(chatham.before), tz.formatTime(chatham.after)]).toEqual([
      '03:45',
      '02:45',
    ]);
    expect(tz.daylightSaving('Pacific/Chatham', now)).toMatchObject({
      inEffect: true,
      standardOffset: 12.75 * H,
    });
    const stJohns = tz.nextClockChange('America/St_Johns', Date.UTC(2026, 6, 1));
    expect(iso(stJohns?.instant)).toBe('2026-11-01T04:30:00.000Z');
    expect(tz.nextClockChange('Asia/Kathmandu', now)).toBeUndefined();
    expect(tz.nextClockChange('Asia/Kolkata', now)).toBeUndefined();
    expect(tz.daylightSaving('Asia/Kathmandu', now)).toEqual({
      observed: false,
      inEffect: false,
      offset: 5.75 * H,
      standardOffset: 5.75 * H,
    });
  });

  it('knows zones that dropped daylight saving', async () => {
    const tz = await import('./index');
    // Brazil's last change was on 2019-02-17; Iran's on 2022-09-21.
    expect(tz.daylightSaving('America/Sao_Paulo', Date.UTC(2019, 0, 1))).toMatchObject({
      observed: true,
      inEffect: true,
    });
    const after = tz.daylightSaving('America/Sao_Paulo', Date.UTC(2019, 5, 1));
    expect(after.observed).toBe(false);
    expect(after.inEffect).toBe(false);
    expect(after.next).toBeUndefined();
    expect(iso(after.previous?.instant)).toBe('2019-02-17T02:00:00.000Z');
    expect(tz.daylightSaving('America/Sao_Paulo', Date.UTC(2026, 0, 1))).toEqual({
      observed: false,
      inEffect: false,
      offset: -3 * H,
      standardOffset: -3 * H,
    });
    const tehran = tz.daylightSaving('Asia/Tehran', Date.UTC(2022, 6, 1));
    expect(tehran).toMatchObject({ observed: true, inEffect: true, standardOffset: 3.5 * H });
    expect(iso(tehran.next?.instant)).toBe('2022-09-21T19:30:00.000Z');
    expect(tz.daylightSaving('Asia/Tehran', Date.UTC(2023, 0, 1)).observed).toBe(false);
  });

  it('does not call a one-off change of offset daylight saving', async () => {
    const tz = await import('./index');
    // Moscow moved from UTC+4 to UTC+3 for good on 2014-10-26.
    const moscow = tz.daylightSaving('Europe/Moscow', Date.UTC(2014, 6, 1));
    expect(moscow).toMatchObject({ observed: false, inEffect: false, standardOffset: 4 * H });
    expect(iso(moscow.next?.instant)).toBe('2014-10-25T22:00:00.000Z');
    expect(tz.daylightSaving('America/Phoenix', Date.UTC(2026, 6, 1)).observed).toBe(false);
    expect(tz.daylightSaving('UTC', Date.UTC(2026, 6, 1)).observed).toBe(false);
  });

  it('respects the horizon', async () => {
    const tz = await import('./index');
    const now = Date.UTC(2026, 6, 1);
    expect(tz.nextClockChange('America/Chicago', now, 30 * tz.DAY_MS)).toBeUndefined();
    expect(tz.nextClockChange('America/Chicago', now, 0)).toBeUndefined();
    expect(tz.nextClockChange('America/Chicago', now, -5)).toBeUndefined();
    expect(tz.previousClockChange('America/Chicago', now, 30 * tz.DAY_MS)).toBeUndefined();
    // The change is 123 days and 7 hours away: a horizon ending on it includes it.
    const reach = 123 * tz.DAY_MS + 7 * H;
    expect(tz.nextClockChange('America/Chicago', now, reach - 1000)).toBeUndefined();
    expect(iso(tz.nextClockChange('America/Chicago', now, reach)?.instant)).toBe(
      '2026-11-01T07:00:00.000Z',
    );
  });

  it('agrees with a day-by-day scan for every zone the runtime knows', async () => {
    const tz = await import('./index');
    const from = Date.UTC(2026, 11, 5, 13, 7, 9);
    for (const zone of tz.supportedZones()) {
      const change = tz.nextClockChange(zone, from);
      const start = tz.offsetMs(zone, from);
      let firstDay: number | undefined;
      for (let t = from + tz.DAY_MS; t <= from + tz.CHANGE_HORIZON_MS; t += tz.DAY_MS) {
        if (tz.offsetMs(zone, t) !== start) {
          firstDay = t;
          break;
        }
      }
      if (firstDay === undefined) {
        expect(change, zone).toBeUndefined();
        continue;
      }
      expect(change, zone).toBeDefined();
      if (!change) continue;
      expect(change.instant, zone).toBeLessThanOrEqual(firstDay);
      expect(change.instant, zone).toBeGreaterThan(firstDay - tz.DAY_MS);
      expect(tz.offsetMs(zone, change.instant), zone).toBe(change.offsetAfter);
      expect(tz.offsetMs(zone, change.instant - 1000), zone).toBe(change.offsetBefore);
      expect(change.offsetBefore, zone).toBe(start);
      expect(change.instant % 1000).toBe(0);
    }
  });
});

describe('zone names', () => {
  const january = Date.UTC(2026, 0, 15);
  const july = Date.UTC(2026, 6, 15);

  it('gives the short and long name in force', async () => {
    const tz = await import('./index');
    expect(tz.zoneNames('America/Chicago', january)).toEqual({
      short: 'CST',
      long: 'Central Standard Time',
    });
    expect(tz.zoneNames('America/Chicago', july)).toEqual({
      short: 'CDT',
      long: 'Central Daylight Time',
    });
    expect(tz.zoneNames('America/New_York', july).short).toBe('EDT');
    expect(tz.zoneNames('America/Los_Angeles', january).short).toBe('PST');
  });

  it('leaves out names that are only an offset', async () => {
    const tz = await import('./index');
    // Most runtimes give "GMT+9" as the short name here.
    const tokyo = tz.zoneNames('Asia/Tokyo', january);
    expect(tokyo.long).toBe('Japan Standard Time');
    expect(tokyo.short ?? '').not.toMatch(/\d/);
    const kolkata = tz.zoneNames('Asia/Kolkata', january);
    expect(kolkata.short ?? '').not.toMatch(/\d/);
    for (const zone of tz.supportedZones()) {
      const names = tz.zoneNames(zone, july);
      expect(names.short ?? '', zone).not.toMatch(/\d/);
      expect(names.long ?? '', zone).not.toMatch(/\d/);
    }
  });

  it('takes a locale and refuses unknown zones', async () => {
    const tz = await import('./index');
    expect(tz.zoneNames('Europe/Berlin', july, 'en-GB').short).toBe('CEST');
    expect(() => tz.zoneNames('Mars/Olympus_Mons', july)).toThrow(
      '“Mars/Olympus_Mons” is not a time zone this browser knows.',
    );
    expect(tz.zoneNames('UTC', july).short).toBe('UTC');
  });
});

describe('clock changes against known dates', () => {
  const iso = (instant: number | undefined) =>
    instant === undefined ? undefined : new Date(instant).toISOString();

  /** Every change from `from` on, `count` of them, as ISO instants. */
  async function changes(zone: string, from: number, count: number) {
    const tz = await import('./index');
    const found: string[] = [];
    let at = from;
    for (let i = 0; i < count; i += 1) {
      const change = tz.nextClockChange(zone, at);
      if (!change) break;
      found.push(new Date(change.instant).toISOString());
      at = change.instant;
    }
    return found;
  }

  it('finds the US changes for several years: second Sunday in March, first in November, 02:00 local', async () => {
    const from = Date.UTC(2024, 0, 1);
    expect(await changes('America/New_York', from, 8)).toEqual([
      '2024-03-10T07:00:00.000Z',
      '2024-11-03T06:00:00.000Z',
      '2025-03-09T07:00:00.000Z',
      '2025-11-02T06:00:00.000Z',
      '2026-03-08T07:00:00.000Z',
      '2026-11-01T06:00:00.000Z',
      '2027-03-14T07:00:00.000Z',
      '2027-11-07T06:00:00.000Z',
    ]);
    expect(await changes('America/Chicago', from, 4)).toEqual([
      '2024-03-10T08:00:00.000Z',
      '2024-11-03T07:00:00.000Z',
      '2025-03-09T08:00:00.000Z',
      '2025-11-02T07:00:00.000Z',
    ]);
    expect(await changes('America/Los_Angeles', Date.UTC(2027, 0, 1), 4)).toEqual([
      '2027-03-14T10:00:00.000Z',
      '2027-11-07T09:00:00.000Z',
      '2028-03-12T10:00:00.000Z',
      '2028-11-05T09:00:00.000Z',
    ]);
  });

  it('finds the European changes: last Sundays of March and October at 01:00 UTC', async () => {
    const tz = await import('./index');
    const expected = [
      '2025-03-30T01:00:00.000Z',
      '2025-10-26T01:00:00.000Z',
      '2026-03-29T01:00:00.000Z',
      '2026-10-25T01:00:00.000Z',
      '2027-03-28T01:00:00.000Z',
      '2027-10-31T01:00:00.000Z',
      '2028-03-26T01:00:00.000Z',
      '2028-10-29T01:00:00.000Z',
    ];
    const from = Date.UTC(2025, 0, 1);
    expect(await changes('Europe/London', from, 8)).toEqual(expected);
    expect(await changes('Europe/Paris', from, 8)).toEqual(expected);
    const london = tz.nextClockChange('Europe/London', from);
    expect(london && [tz.formatTime(london.before), tz.formatTime(london.after)]).toEqual([
      '01:00',
      '02:00',
    ]);
    const paris = tz.nextClockChange('Europe/Paris', Date.UTC(2027, 6, 1));
    expect(paris && [tz.formatDate(paris.before), tz.formatTime(paris.before)]).toEqual([
      '2027-10-31',
      '03:00',
    ]);
    expect(paris && tz.formatTime(paris.after)).toBe('02:00');
  });

  it('finds the southern changes in New Zealand and Chile', async () => {
    // New Zealand: forward at 02:00 on the last Sunday in September, back at 03:00 on the first Sunday in April.
    expect(await changes('Pacific/Auckland', Date.UTC(2026, 0, 1), 4)).toEqual([
      '2026-04-04T14:00:00.000Z',
      '2026-09-26T14:00:00.000Z',
      '2027-04-03T14:00:00.000Z',
      '2027-09-25T14:00:00.000Z',
    ]);
    // Chile: the first Sunday on or after the 2nd, in April at 03:00 UTC and in September at 04:00 UTC.
    expect(await changes('America/Santiago', Date.UTC(2026, 0, 1), 2)).toEqual([
      '2026-04-05T03:00:00.000Z',
      '2026-09-06T04:00:00.000Z',
    ]);
  });

  it('finds no change in zones without daylight saving, either way', async () => {
    const tz = await import('./index');
    const now = Date.UTC(2026, 11, 5, 13);
    for (const zone of ['Asia/Kolkata', 'Asia/Tokyo', 'America/Phoenix', 'UTC', 'Asia/Kathmandu']) {
      expect(tz.nextClockChange(zone, now), zone).toBeUndefined();
      expect(tz.previousClockChange(zone, now), zone).toBeUndefined();
      expect(tz.daylightSaving(zone, now), zone).toMatchObject({
        observed: false,
        inEffect: false,
      });
    }
  });

  it('is exact at a change, a second before and a second after', async () => {
    const tz = await import('./index');
    for (const [zone, change, prior, following] of [
      [
        'America/Chicago',
        Date.UTC(2026, 10, 1, 7),
        Date.UTC(2026, 2, 8, 8),
        Date.UTC(2027, 2, 14, 8),
      ],
      [
        'Europe/Paris',
        Date.UTC(2026, 2, 29, 1),
        Date.UTC(2025, 9, 26, 1),
        Date.UTC(2026, 9, 25, 1),
      ],
      [
        'Pacific/Chatham',
        Date.UTC(2026, 8, 26, 14),
        Date.UTC(2026, 3, 4, 14),
        Date.UTC(2027, 3, 3, 14),
      ],
    ] as const) {
      expect(tz.nextClockChange(zone, change - 1000)?.instant, zone).toBe(change);
      expect(tz.nextClockChange(zone, change)?.instant, zone).toBe(following);
      expect(tz.nextClockChange(zone, change + 1000)?.instant, zone).toBe(following);
      expect(tz.previousClockChange(zone, change - 1000)?.instant, zone).toBe(prior);
      expect(tz.previousClockChange(zone, change)?.instant, zone).toBe(change);
      expect(tz.previousClockChange(zone, change + 1000)?.instant, zone).toBe(change);
      const before = tz.daylightSaving(zone, change - 1000);
      const at = tz.daylightSaving(zone, change);
      expect(before.offset, zone).not.toBe(at.offset);
      expect(before.inEffect, zone).toBe(!at.inEffect);
      expect(before.standardOffset, zone).toBe(at.standardOffset);
    }
  });

  it('gives the direction and amount of a change of base offset', async () => {
    const tz = await import('./index');
    // Pyongyang moved from UTC+08:30 to UTC+09:00 at 23:30 on 4 May 2018, straight to midnight.
    const pyongyang = tz.nextClockChange('Asia/Pyongyang', Date.UTC(2018, 0, 1));
    expect(iso(pyongyang?.instant)).toBe('2018-05-04T15:00:00.000Z');
    expect(pyongyang).toMatchObject({ offsetBefore: 8.5 * H, offsetAfter: 9 * H });
    expect(pyongyang && [tz.formatDate(pyongyang.before), tz.formatTime(pyongyang.before)]).toEqual(
      ['2018-05-04', '23:30'],
    );
    expect(pyongyang && [tz.formatDate(pyongyang.after), tz.formatTime(pyongyang.after)]).toEqual([
      '2018-05-05',
      '00:00',
    ]);
    expect(tz.daylightSaving('Asia/Pyongyang', Date.UTC(2018, 0, 1)).observed).toBe(false);
    // Caracas moved from UTC−04:30 to UTC−04:00 on 1 May 2016 at 02:30.
    const caracas = tz.nextClockChange('America/Caracas', Date.UTC(2016, 0, 1));
    expect(iso(caracas?.instant)).toBe('2016-05-01T07:00:00.000Z');
    expect(caracas).toMatchObject({ offsetBefore: -4.5 * H, offsetAfter: -4 * H });
    expect(tz.daylightSaving('America/Caracas', Date.UTC(2016, 6, 1))).toMatchObject({
      observed: false,
      inEffect: false,
      offset: -4 * H,
    });
  });

  it('ends an unknown or malformed zone in words, never a raw error', async () => {
    const tz = await import('./index');
    const { ToolError } = await import('@/lib/errors');
    const now = Date.UTC(2026, 11, 5);
    for (const zone of ['Mars/Olympus_Mons', '', 'America/', '../etc/passwd', 'x'.repeat(500)]) {
      for (const call of [
        () => tz.nextClockChange(zone, now),
        () => tz.previousClockChange(zone, now),
        () => tz.daylightSaving(zone, now),
        () => tz.zoneNames(zone, now),
      ]) {
        expect(call, zone).toThrow(ToolError);
      }
    }
  });
});

describe('search horizon bounds', () => {
  it('keeps the search bounded whatever horizon it is given', async () => {
    const tz = await import('./index');
    const now = Date.UTC(2026, 11, 5);
    for (const horizon of [Infinity, 1e300, Number.MAX_VALUE]) {
      expect(tz.nextClockChange('UTC', now, horizon)).toBeUndefined();
      expect(tz.previousClockChange('UTC', now, horizon)).toBeUndefined();
    }
    for (const horizon of [NaN, -Infinity, -1]) {
      expect(tz.nextClockChange('America/Chicago', now, horizon)).toBeUndefined();
      expect(tz.previousClockChange('America/Chicago', now, horizon)).toBeUndefined();
    }
  });

  it('searches as far as the stated maximum and no further', async () => {
    const tz = await import('./index');
    const from = Date.UTC(2009, 0, 1);
    // Moscow's change of 2014-10-26 is three and a half years after 2011-04-01.
    const moscow = tz.nextClockChange('Europe/Moscow', Date.UTC(2011, 3, 1), Infinity);
    expect(moscow?.instant).toBe(Date.UTC(2014, 9, 25, 22));
    expect(tz.MAX_CHANGE_HORIZON_MS).toBe(10 * tz.CHANGE_HORIZON_MS);
    // Kolkata last changed in 1945: more than the maximum before 2009, within it from 1950.
    expect(tz.previousClockChange('Asia/Kolkata', from, Infinity)).toBeUndefined();
    expect(tz.previousClockChange('Asia/Kolkata', Date.UTC(1950, 0, 1), Infinity)?.instant).toBe(
      tz.previousClockChange('Asia/Kolkata', Date.UTC(1950, 0, 1), 5 * tz.CHANGE_HORIZON_MS)
        ?.instant,
    );
  });
});

describe('instants a date cannot hold', () => {
  const LAST = 8.64e15;

  it('refuses them in words in every clock-change and name export', async () => {
    const tz = await import('./index');
    const { ToolError } = await import('@/lib/errors');
    for (const instant of [NaN, Infinity, -Infinity, LAST + 1000, -LAST - 1000, 1e300]) {
      for (const call of [
        () => tz.nextClockChange('America/Chicago', instant),
        () => tz.previousClockChange('America/Chicago', instant),
        () => tz.daylightSaving('America/Chicago', instant),
        () => tz.zoneNames('America/Chicago', instant),
      ]) {
        expect(call, String(instant)).toThrow(ToolError);
        expect(call, String(instant)).toThrow('That moment is outside the range of dates');
      }
    }
  });

  it('stops a day short of either end, so every wall time stays representable', async () => {
    const tz = await import('./index');
    const { ToolError } = await import('@/lib/errors');
    const EDGE = LAST - tz.DAY_MS;
    // East of UTC the wall time passes the top end first; west of it, the bottom end.
    for (const zone of ['UTC', 'Asia/Tokyo', 'Pacific/Kiritimati']) {
      for (const instant of [LAST, LAST - 1000, EDGE + 1000]) {
        expect(() => tz.nextClockChange(zone, instant), zone).toThrow(ToolError);
        expect(() => tz.daylightSaving(zone, instant), zone).toThrow(ToolError);
        expect(() => tz.zoneNames(zone, instant), zone).toThrow(ToolError);
      }
      expect(tz.nextClockChange(zone, EDGE - 1000), zone).toBeUndefined();
      expect(tz.nextClockChange(zone, LAST - 10 * tz.DAY_MS), zone).toBeUndefined();
      expect(tz.daylightSaving(zone, EDGE).observed, zone).toBe(false);
    }
    for (const zone of ['UTC', 'America/Chicago', 'Pacific/Pago_Pago']) {
      for (const instant of [-LAST, -LAST + 1000, -EDGE - 1000]) {
        expect(() => tz.previousClockChange(zone, instant), zone).toThrow(ToolError);
        expect(() => tz.daylightSaving(zone, instant), zone).toThrow(ToolError);
      }
      expect(tz.previousClockChange(zone, -EDGE + 1000), zone).toBeUndefined();
      expect(tz.previousClockChange(zone, -LAST + 10 * tz.DAY_MS), zone).toBeUndefined();
    }
    expect(tz.zoneNames('UTC', -EDGE).short).toBe('UTC');
  });

  it('never returns a change or a status with a field that is not a finite number', async () => {
    const tz = await import('./index');
    const finite = (value: unknown, path: string): void => {
      if (typeof value === 'number') expect(Number.isFinite(value), path).toBe(true);
      else if (value && typeof value === 'object') {
        for (const [key, inner] of Object.entries(value)) finite(inner, `${path}.${key}`);
      }
    };
    const near = [LAST - tz.DAY_MS, LAST - 10 * tz.DAY_MS, LAST - 400 * tz.DAY_MS];
    const zones = [
      'UTC',
      'Asia/Tokyo',
      'Pacific/Kiritimati',
      'America/Chicago',
      'Pacific/Pago_Pago',
    ];
    for (const zone of zones) {
      for (const instant of [...near, ...near.map((value) => -value), Date.UTC(2026, 11, 5)]) {
        const label = `${zone} ${instant}`;
        finite(tz.nextClockChange(zone, instant, Infinity), `${label} next`);
        finite(tz.previousClockChange(zone, instant, Infinity), `${label} previous`);
        finite(tz.daylightSaving(zone, instant), `${label} status`);
      }
    }
  });
});

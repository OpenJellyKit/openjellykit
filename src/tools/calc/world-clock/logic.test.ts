import { describe, expect, it } from 'vitest';
import { supportedZones } from '@/engines/time-zones';
import {
  addZone,
  clockFace,
  MAX_CLOCKS,
  parseZoneList,
  removeZone,
  serializeZoneList,
} from './logic';

describe('zone lists', () => {
  it('keeps valid zones in order without repeats', () => {
    expect(parseZoneList(' Europe/London, Asia/Tokyo ,Europe/London,,Mars/Base,__proto__')).toEqual(
      ['Europe/London', 'Asia/Tokyo'],
    );
    expect(parseZoneList('')).toEqual([]);
  });

  it('stops at the cap however long the address is', () => {
    const many = Array.from({ length: 5000 }, () => 'UTC,Asia/Tokyo').join(',');
    expect(parseZoneList(many)).toEqual(['UTC', 'Asia/Tokyo']);
    const thirty = supportedZones().slice(0, 30);
    expect(thirty).toHaveLength(30);
    expect(parseZoneList(thirty.join(','))).toEqual(thirty.slice(0, MAX_CLOCKS));
  });

  it('round-trips', () => {
    const zones = ['Asia/Kolkata', 'America/Argentina/Buenos_Aires'];
    expect(parseZoneList(serializeZoneList(zones))).toEqual(zones);
  });

  it('adds, refuses duplicates and respects the cap', () => {
    expect(addZone(['UTC'], 'Asia/Tokyo')).toEqual({ zones: ['UTC', 'Asia/Tokyo'] });
    expect(addZone(['Asia/Tokyo'], 'Asia/Tokyo').refusal).toBe('Tokyo is already on the board.');
    const full = Array.from({ length: MAX_CLOCKS }, (_, i) => `Zone/${i}`);
    expect(addZone(full, 'UTC').refusal).toBe(
      'You can show up to 24 cities. Remove one to add another.',
    );
    expect(addZone([], 'Not/AZone')).toEqual({ zones: [] });
  });

  it('removes', () => {
    expect(removeZone(['UTC', 'Asia/Tokyo'], 'UTC')).toEqual(['Asia/Tokyo']);
    expect(removeZone(['UTC'], 'Asia/Tokyo')).toEqual(['UTC']);
  });
});

describe('clockFace', () => {
  // 2026-07-01 22:30:05 UTC, a Wednesday.
  const now = Date.UTC(2026, 6, 1, 22, 30, 5);

  it('shows time, date, offset and difference', () => {
    expect(clockFace('Asia/Tokyo', now, 'Europe/London')).toEqual({
      zone: 'Asia/Tokyo',
      city: 'Tokyo',
      time: '07:30:05',
      date: 'Thu 2026-07-02',
      offset: 'UTC+09:00',
      difference: '+8 h from you',
      relation: 'Tomorrow',
      daytime: true,
    });
  });

  it('marks earlier days, night and half-hour differences', () => {
    const face = clockFace('America/Los_Angeles', now, 'Asia/Kolkata');
    expect(face.relation).toBe('Yesterday');
    expect(face.time).toBe('15:30:05');
    expect(clockFace('Asia/Kolkata', now, 'America/Los_Angeles')).toMatchObject({
      relation: 'Tomorrow',
      time: '04:00:05',
      daytime: false,
      difference: '+12:30 h from you',
    });
    expect(clockFace('Pacific/Pago_Pago', now, 'Pacific/Kiritimati').relation).toBe('Yesterday');
  });

  it('says when a zone matches the viewer', () => {
    expect(clockFace('Europe/London', now, 'Europe/London').difference).toBe('Same time as you');
  });

  it('switches day and night at 06:00 and 18:00', () => {
    expect(clockFace('UTC', Date.UTC(2026, 0, 1, 5, 59, 59), 'UTC').daytime).toBe(false);
    expect(clockFace('UTC', Date.UTC(2026, 0, 1, 6), 'UTC').daytime).toBe(true);
    expect(clockFace('UTC', Date.UTC(2026, 0, 1, 17, 59, 59), 'UTC').daytime).toBe(true);
    expect(clockFace('UTC', Date.UTC(2026, 0, 1, 18), 'UTC').daytime).toBe(false);
  });
});

describe('zoneSeason', () => {
  const december = Date.UTC(2026, 11, 5, 12);
  const july = Date.UTC(2026, 6, 1, 12);

  it('names US time and says when it next changes', async () => {
    const { zoneSeason } = await import('./logic');
    expect(zoneSeason('America/Chicago', december)).toEqual({
      name: 'CST (Central Standard Time)',
      daylight: 'Standard time until Sun 2027-03-14 at 02:00, when clocks go forward 1 h.',
      until: december + 86_400_000,
    });
    expect(zoneSeason('America/New_York', july)).toEqual({
      name: 'EDT (Eastern Daylight Time)',
      daylight: 'Daylight saving time until Sun 2026-11-01 at 02:00, when clocks go back 1 h.',
      until: july + 86_400_000,
    });
    expect(zoneSeason('America/Los_Angeles', july).name).toBe('PDT (Pacific Daylight Time)');
    // Close to a change, the description holds only until the change.
    expect(zoneSeason('America/Chicago', Date.UTC(2027, 2, 14, 7)).until).toBe(
      Date.UTC(2027, 2, 14, 8),
    );
  });

  it('handles the southern hemisphere, half hours and zones without daylight saving', async () => {
    const { zoneSeason } = await import('./logic');
    expect(zoneSeason('Australia/Sydney', december).daylight).toBe(
      'Daylight saving time until Sun 2027-04-04 at 03:00, when clocks go back 1 h.',
    );
    expect(zoneSeason('Australia/Lord_Howe', december).daylight).toBe(
      'Daylight saving time until Sun 2027-04-04 at 02:00, when clocks go back 30 min.',
    );
    expect(zoneSeason('Asia/Kathmandu', december)).toEqual({
      name: 'Nepal Time',
      daylight: 'No daylight saving time.',
      until: december + 86_400_000,
    });
    expect(zoneSeason('America/Sao_Paulo', december).daylight).toBe('No daylight saving time.');
    expect(zoneSeason('Asia/Tokyo', december).name).toBe('Japan Standard Time');
  });

  it('describes a one-off change of offset without calling it daylight saving', async () => {
    const { zoneSeason } = await import('./logic');
    expect(zoneSeason('Europe/Moscow', Date.UTC(2014, 6, 1)).daylight).toBe(
      'No daylight saving time. Clocks change to UTC+03:00 on Sun 2014-10-26 at 02:00.',
    );
  });

  it('never shows an offset as a name', async () => {
    const { zoneSeason } = await import('./logic');
    for (const zone of supportedZones()) {
      const season = zoneSeason(zone, july);
      expect(season.name ?? '', zone).not.toMatch(/GMT[+\-−]|UTC[+\-−]/);
      expect(season.daylight.length, zone).toBeGreaterThan(0);
      expect(season.until, zone).toBeGreaterThan(july);
    }
  });

  it('formats the size of a change', async () => {
    const { changeAmount } = await import('./logic');
    const change = (minutes: number) => ({
      instant: 0,
      offsetBefore: 0,
      offsetAfter: minutes * 60_000,
      before: { year: 2026, month: 1, day: 1, hour: 0, minute: 0, second: 0, weekday: 4 },
      after: { year: 2026, month: 1, day: 1, hour: 0, minute: 0, second: 0, weekday: 4 },
    });
    expect(changeAmount(change(60))).toBe('1 h');
    expect(changeAmount(change(-60))).toBe('1 h');
    expect(changeAmount(change(30))).toBe('30 min');
    expect(changeAmount(change(-90))).toBe('1 h 30 min');
    expect(changeAmount(change(120))).toBe('2 h');
  });
});

describe('createSeasonCache', () => {
  it('computes once until the next change, then again', async () => {
    const { createSeasonCache, zoneSeason } = await import('./logic');
    const calls: number[] = [];
    const seasonOf = createSeasonCache((zone, now) => {
      calls.push(now);
      return zoneSeason(zone, now);
    });
    const change = Date.UTC(2026, 10, 1, 7);
    // Within a day of the change, the cached answer holds until the change itself.
    const start = change - 3_600_000;
    for (let t = start; t < change; t += 1000) seasonOf('America/Chicago', t);
    expect(calls).toEqual([start]);
    const after = seasonOf('America/Chicago', change);
    expect(calls).toEqual([start, change]);
    expect(after.name).toBe('CST (Central Standard Time)');
    // A clock set back is not served a description from its future.
    seasonOf('America/Chicago', start);
    expect(calls).toHaveLength(3);
    // Each zone has its own entry.
    seasonOf('Asia/Tokyo', start);
    seasonOf('Asia/Tokyo', start + 1000);
    expect(calls).toHaveLength(4);
  });

  it('looks again after a day even with no change ahead', async () => {
    const { createSeasonCache, zoneSeason } = await import('./logic');
    let count = 0;
    const seasonOf = createSeasonCache((zone, now) => {
      count += 1;
      return zoneSeason(zone, now);
    });
    const now = Date.UTC(2026, 0, 1);
    seasonOf('UTC', now);
    seasonOf('UTC', now + 86_399_000);
    expect(count).toBe(1);
    seasonOf('UTC', now + 86_400_000);
    expect(count).toBe(2);
  });
});

describe('zoneSeason on the day of a change', () => {
  it('switches name and sentence at the change itself, not a second early or late', async () => {
    const { createSeasonCache, zoneSeason } = await import('./logic');
    const spring = Date.UTC(2027, 2, 14, 8);
    expect(zoneSeason('America/Chicago', spring - 1000)).toMatchObject({
      name: 'CST (Central Standard Time)',
      daylight: 'Standard time until Sun 2027-03-14 at 02:00, when clocks go forward 1 h.',
      until: spring,
    });
    expect(zoneSeason('America/Chicago', spring)).toMatchObject({
      name: 'CDT (Central Daylight Time)',
      daylight: 'Daylight saving time until Sun 2027-11-07 at 02:00, when clocks go back 1 h.',
    });
    const fall = Date.UTC(2026, 10, 1, 6);
    expect(zoneSeason('America/New_York', fall - 1000)).toMatchObject({
      name: 'EDT (Eastern Daylight Time)',
      daylight: 'Daylight saving time until Sun 2026-11-01 at 02:00, when clocks go back 1 h.',
    });
    expect(zoneSeason('America/New_York', fall + 1000)).toMatchObject({
      name: 'EST (Eastern Standard Time)',
      daylight: 'Standard time until Sun 2027-03-14 at 02:00, when clocks go forward 1 h.',
    });
    // A clock ticking through the change reads the new season on the first tick after it.
    const seasonOf = createSeasonCache();
    for (let t = fall - 5000; t < fall; t += 1000) {
      expect(seasonOf('America/New_York', t).name).toBe('EDT (Eastern Daylight Time)');
    }
    expect(seasonOf('America/New_York', fall).name).toBe('EST (Eastern Standard Time)');
  });

  it('dates a European change in the zone’s own time', async () => {
    const { zoneSeason } = await import('./logic');
    expect(zoneSeason('Europe/London', Date.UTC(2026, 6, 1)).daylight).toBe(
      'Daylight saving time until Sun 2026-10-25 at 02:00, when clocks go back 1 h.',
    );
    expect(zoneSeason('Europe/Paris', Date.UTC(2026, 11, 5)).daylight).toBe(
      'Standard time until Sun 2027-03-28 at 02:00, when clocks go forward 1 h.',
    );
  });
});

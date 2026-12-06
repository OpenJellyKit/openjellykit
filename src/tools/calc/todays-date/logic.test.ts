import { describe, expect, it } from 'vitest';
import { dateFacts, dayKey, msUntilNextDay, todayFacts, todayReadout } from './logic';

// Times are built from local parts, so every test means the same day in any time zone.
const at = (y: number, m: number, d: number, h = 12, min = 0, sec = 0, ms = 0) =>
  new Date(y, m - 1, d, h, min, sec, ms).getTime();

describe('dateFacts', () => {
  it('writes a known date every way', () => {
    const facts = dateFacts({ year: 2026, month: 12, day: 5 }, { timeZone: 'Europe/London' });
    expect(facts).toMatchObject({
      weekday: 'Saturday',
      month: 'December',
      longUs: 'Saturday, December 5, 2026',
      longUk: 'Saturday 5 December 2026',
      numericUs: '12/05/2026',
      numericUk: '05/12/2026',
      iso: '2026-12-05',
      isoWeekDate: '2026-W49-6',
      ordinalDate: '2026-339',
      week: 49,
      weekYear: 2026,
      weeksInWeekYear: 53,
      dayOfYear: 339,
      daysInYear: 365,
      daysLeft: 26,
      leapYear: false,
      timeZone: 'Europe/London',
    });
  });

  it('handles the first and last days of a year', () => {
    const first = dateFacts({ year: 2026, month: 1, day: 1 });
    expect(first.dayOfYear).toBe(1);
    expect(first.daysLeft).toBe(364);
    expect(first.weekday).toBe('Thursday');
    expect(first.isoWeekDate).toBe('2026-W01-4');
    const last = dateFacts({ year: 2026, month: 12, day: 31 });
    expect(last.dayOfYear).toBe(365);
    expect(last.daysLeft).toBe(0);
    expect(last.isoWeekDate).toBe('2026-W53-4');
  });

  it('puts early January in the previous ISO year when its Thursday is there', () => {
    const facts = dateFacts({ year: 2027, month: 1, day: 1 });
    expect(facts.week).toBe(53);
    expect(facts.weekYear).toBe(2026);
    expect(facts.isoWeekDate).toBe('2026-W53-5');
    const monday = dateFacts({ year: 2024, month: 12, day: 30 });
    expect(monday.weekYear).toBe(2025);
    expect(monday.week).toBe(1);
    expect(monday.weeksInWeekYear).toBe(52);
  });

  it('counts leap years and 29 February', () => {
    const leap = dateFacts({ year: 2028, month: 2, day: 29 });
    expect(leap.leapYear).toBe(true);
    expect(leap.daysInYear).toBe(366);
    expect(leap.dayOfYear).toBe(60);
    expect(leap.daysLeft).toBe(306);
    expect(leap.longUs).toBe('Tuesday, February 29, 2028');
    expect(dateFacts({ year: 2100, month: 3, day: 1 }).leapYear).toBe(false);
    expect(dateFacts({ year: 2000, month: 12, day: 31 }).dayOfYear).toBe(366);
  });

  it('pads small years and single digits', () => {
    const facts = dateFacts({ year: 987, month: 3, day: 4 });
    expect(facts.iso).toBe('0987-03-04');
    expect(facts.numericUs).toBe('03/04/0987');
    expect(facts.numericUk).toBe('04/03/0987');
  });

  it('writes the date in the reader’s language', () => {
    const facts = dateFacts({ year: 2026, month: 12, day: 5 }, { locale: 'de-DE' });
    expect(facts.local).toContain('Samstag');
    expect(facts.local).toContain('2026');
    // The US and UK forms stay in English whatever the language.
    expect(facts.longUs).toBe('Saturday, December 5, 2026');
  });
});

describe('todayFacts', () => {
  it('reads the device’s day at the given time', () => {
    expect(todayFacts(at(2026, 12, 5, 0, 0, 0)).iso).toBe('2026-12-05');
    expect(todayFacts(at(2026, 12, 5, 23, 59, 59, 999)).iso).toBe('2026-12-05');
    expect(todayFacts(at(2027, 1, 1, 0, 0, 0)).iso).toBe('2027-01-01');
  });

  it('names the device time zone unless told otherwise', () => {
    expect(todayFacts(at(2026, 6, 1)).timeZone).toBe(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    expect(todayFacts(at(2026, 6, 1), { timeZone: 'Asia/Tokyo' }).timeZone).toBe('Asia/Tokyo');
  });
});

describe('msUntilNextDay', () => {
  it('counts to the coming midnight', () => {
    expect(msUntilNextDay(at(2026, 12, 31, 23, 59, 50))).toBe(10_000);
    expect(msUntilNextDay(at(2026, 12, 31, 23, 59, 59, 999))).toBe(1);
    expect(msUntilNextDay(at(2026, 6, 1, 0, 0, 0))).toBe(
      at(2026, 6, 2, 0, 0, 0) - at(2026, 6, 1, 0, 0, 0),
    );
  });
});

describe('dayKey', () => {
  it('changes at midnight and with the time zone, not before', () => {
    const evening = dayKey(at(2026, 12, 5, 23, 59, 59), 'UTC');
    expect(dayKey(at(2026, 12, 5, 0, 0, 1), 'UTC')).toBe(evening);
    expect(dayKey(at(2026, 12, 6, 0, 0, 0), 'UTC')).not.toBe(evening);
    expect(dayKey(at(2026, 12, 5, 23, 59, 59), 'Asia/Tokyo')).not.toBe(evening);
  });
});

describe('todayReadout', () => {
  const facts = dateFacts({ year: 2026, month: 12, day: 5 }, { timeZone: 'America/Chicago' });
  const readout = todayReadout(facts);

  it('announces the date and leads with it', () => {
    expect(readout.summary?.text).toBe('Today is Saturday, December 5, 2026.');
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      'Saturday, December 5, 2026',
      '49',
      '339',
      '26',
    ]);
  });

  it('offers every form ready to copy', () => {
    const values = readout.sections.flatMap((section) =>
      section.kind === 'rows' ? section.rows.filter((row) => row.copy).map((row) => row.value) : [],
    );
    expect(values).toEqual(
      expect.arrayContaining(['12/05/2026', '05/12/2026', '2026-12-05', '2026-W49-6', '2026-339']),
    );
  });

  it('says the date comes from the device and its zone', () => {
    const note = readout.sections.at(-1);
    expect(note?.kind === 'note' && note.text).toContain('(America/Chicago)');
    const bare = todayReadout(dateFacts({ year: 2026, month: 12, day: 5 })).sections.at(-1);
    expect(bare?.kind === 'note' && bare.text).toContain('device’s clock and time zone');
  });
});

describe('known answers at the edges', () => {
  /** Runs with the process in another time zone, as a device set to it would be. */
  function inZone(zone: string, run: () => void) {
    const before = process.env.TZ;
    process.env.TZ = zone;
    try {
      run();
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  }

  it('numbers ISO weeks across the turn of the year', () => {
    expect(dateFacts({ year: 2021, month: 1, day: 1 })).toMatchObject({ week: 53, weekYear: 2020 });
    expect(dateFacts({ year: 2021, month: 1, day: 4 })).toMatchObject({ week: 1, weekYear: 2021 });
    expect(dateFacts({ year: 2024, month: 12, day: 30 }).isoWeekDate).toBe('2025-W01-1');
    expect(dateFacts({ year: 2020, month: 12, day: 31 }).weeksInWeekYear).toBe(53);
    expect(dateFacts({ year: 2023, month: 1, day: 1 })).toMatchObject({ week: 52, weekYear: 2022 });
  });

  it('counts days in leap and common years', () => {
    expect(dateFacts({ year: 2024, month: 12, day: 31 })).toMatchObject({
      dayOfYear: 366,
      daysLeft: 0,
      ordinalDate: '2024-366',
    });
    expect(dateFacts({ year: 2024, month: 1, day: 1 }).daysLeft).toBe(365);
    expect(dateFacts({ year: 2024, month: 3, day: 1 }).dayOfYear).toBe(61);
    expect(dateFacts({ year: 2025, month: 3, day: 1 }).dayOfYear).toBe(60);
    expect(dateFacts({ year: 2025, month: 12, day: 31 }).ordinalDate).toBe('2025-365');
  });

  it('pads the numeric forms', () => {
    const facts = dateFacts({ year: 2026, month: 1, day: 9 });
    expect([facts.numericUs, facts.numericUk, facts.iso]).toEqual([
      '01/09/2026',
      '09/01/2026',
      '2026-01-09',
    ]);
    expect(facts.longUk).toBe('Friday 9 January 2026');
  });

  it('reads the local date, not the UTC one, far from UTC', () => {
    const instant = Date.UTC(2026, 11, 5, 10, 30);
    inZone('Pacific/Kiritimati', () => expect(todayFacts(instant).iso).toBe('2026-12-06'));
    inZone('Pacific/Pago_Pago', () => expect(todayFacts(instant).iso).toBe('2026-12-04'));
    inZone('Asia/Kolkata', () =>
      expect(todayFacts(Date.UTC(2026, 11, 5, 18, 29)).iso).toBe('2026-12-05'),
    );
    inZone('Asia/Kolkata', () =>
      expect(todayFacts(Date.UTC(2026, 11, 5, 18, 30)).iso).toBe('2026-12-06'),
    );
  });

  it('wakes exactly at the next local midnight, daylight-saving days included', () => {
    const cases: [string, number][] = [
      ['America/New_York', Date.UTC(2026, 2, 8, 5, 0)],
      ['America/New_York', Date.UTC(2026, 10, 1, 4, 0)],
      ['America/Santiago', Date.UTC(2026, 8, 5, 16, 0)],
      ['America/Santiago', Date.UTC(2026, 3, 4, 12, 0)],
      ['Australia/Lord_Howe', Date.UTC(2026, 9, 3, 12, 0)],
      ['Pacific/Kiritimati', Date.UTC(2026, 11, 31, 9, 59)],
      ['Asia/Kathmandu', Date.UTC(2026, 5, 1, 0, 0)],
    ];
    for (const [zone, now] of cases) {
      inZone(zone, () => {
        const wait = msUntilNextDay(now);
        expect(wait).toBeGreaterThan(0);
        expect(wait).toBeLessThanOrEqual(25 * 3_600_000);
        const today = todayFacts(now).iso;
        expect(todayFacts(now + wait - 1).iso).toBe(today);
        expect(todayFacts(now + wait).iso).not.toBe(today);
        expect(dayKey(now + wait, zone)).not.toBe(dayKey(now, zone));
      });
    }
    inZone('America/New_York', () => {
      expect(msUntilNextDay(Date.UTC(2026, 2, 8, 5, 0))).toBe(23 * 3_600_000);
      expect(msUntilNextDay(Date.UTC(2026, 10, 1, 4, 0))).toBe(25 * 3_600_000);
    });
  });
});

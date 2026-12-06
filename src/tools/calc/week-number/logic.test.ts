import { describe, expect, it } from 'vitest';
import { formatDate } from '@/engines/calendar-date';
import { calculate, readDate, yearInWeeks } from './logic';

const stats = (date: string) => {
  const [first] = calculate({ date }, 'en-US').sections;
  return first?.kind === 'stats' ? first.stats.map((stat) => stat.value) : [];
};

describe('readDate', () => {
  it('reads dates and ISO weeks', () => {
    expect(formatDate(readDate('2026-03-14'))).toBe('2026-03-14');
    expect(formatDate(readDate('2026-W11'))).toBe('2026-03-09');
    expect(formatDate(readDate('2026-w11-6'))).toBe('2026-03-14');
    expect(formatDate(readDate('2026W116'))).toBe('2026-03-14');
    expect(formatDate(readDate('2020-W53-7'))).toBe('2021-01-03');
    expect(formatDate(readDate('2025-W01'))).toBe('2024-12-30');
    expect(formatDate(readDate('0001-W01'))).toBe('0001-01-01');
  });

  it('refuses weeks that do not exist', () => {
    expect(() => readDate('2021-W53')).toThrow(
      'There is no week 53 in 2021: that year has 52 ISO weeks.',
    );
    expect(() => readDate('2026-W00')).toThrow('There is no week 0 in 2026');
    expect(() => readDate('0000-W10')).toThrow('Use a year from 1 to 9999.');
    expect(() => readDate('9999-W52-7')).toThrow('Use a year from 1 to 9999.');
    expect(() => readDate('')).toThrow('Enter a date.');
    expect(() => readDate('week 11')).toThrow('is not a date this tool can read');
  });
});

describe('calculate', () => {
  it('gives the week, week-year and day of the year', () => {
    expect(stats('2026-03-14')).toEqual(['11', '2026', '73 of 365']);
    expect(stats('2024-12-31')).toEqual(['1', '2025', '366 of 366']);
    expect(stats('2021-01-01')).toEqual(['53', '2020', '1 of 365']);
    expect(stats('2026-12-31')).toEqual(['53', '2026', '365 of 365']);
  });

  it('writes every notation and the week’s days', () => {
    const readout = calculate({ date: '2026-03-14' }, 'en-US');
    expect(readout.summary?.text).toBe('Saturday, March 14, 2026 is in week 11 of 2026.');
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      '2026-W11-6',
      '2026-W11',
      '2026-073',
      '2026-03-14',
      '53',
      '292 days',
    ]);
    const table = readout.sections.at(-1);
    expect(table?.kind === 'table' && table.rows[0]).toEqual(['Monday', '2026-03-09']);
    expect(table?.kind === 'table' && table.rows[6]).toEqual(['Sunday', '2026-03-15']);
  });

  it('explains a week that belongs to another year', () => {
    const readout = calculate({ date: '2021-01-01' }, 'en-US');
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: 'This date is in calendar year 2021 but in ISO week-year 2020, because its week has more days in 2020.',
    });
  });

  it('keeps the week table inside the supported years', () => {
    const readout = calculate({ date: '9999-12-31' }, 'en-US');
    const table = readout.sections.at(-1);
    expect(table?.kind === 'table' && table.rows.at(-1)).toEqual(['Friday', '9999-12-31']);
  });
});

describe('yearInWeeks', () => {
  it('counts 53 ISO weeks in the long years and 52 in the others', () => {
    for (const year of [2004, 2009, 2015, 2020, 2026, 2032, 2037, 2043, 2048]) {
      expect(yearInWeeks(year).isoWeeks, String(year)).toBe(53);
    }
    for (const year of [2021, 2022, 2023, 2024, 2025, 2027, 2028, 2100]) {
      expect(yearInWeeks(year).isoWeeks, String(year)).toBe(52);
    }
  });

  it('finds 71 long years in every 400-year cycle', () => {
    let long = 0;
    for (let year = 2000; year < 2400; year += 1) if (yearInWeeks(year).isoWeeks === 53) long += 1;
    expect(long).toBe(71);
  });

  it('gives 52 whole weeks and 1 day, or 2 in a leap year', () => {
    expect(yearInWeeks(2025)).toEqual({
      days: 365,
      isoWeeks: 52,
      wholeWeeks: 52,
      extraDays: 1,
      longBecause: null,
    });
    expect(yearInWeeks(2024)).toMatchObject({ days: 366, wholeWeeks: 52, extraDays: 2 });
    expect(yearInWeeks(1900)).toMatchObject({ days: 365, extraDays: 1 });
    expect(yearInWeeks(2000)).toMatchObject({ days: 366, extraDays: 2 });
  });

  it('says why a year is long', () => {
    expect(yearInWeeks(2026).longBecause).toBe('starts-thursday');
    expect(yearInWeeks(2032).longBecause).toBe('starts-thursday');
    expect(yearInWeeks(2020).longBecause).toBe('leap-starts-wednesday');
    expect(yearInWeeks(2048).longBecause).toBe('leap-starts-wednesday');
  });

  it('works at both ends of the supported years', () => {
    expect(yearInWeeks(1)).toMatchObject({ days: 365, isoWeeks: 52 });
    expect(yearInWeeks(9999)).toMatchObject({ days: 365, isoWeeks: 52 });
  });
});

describe('calculate, the year in weeks', () => {
  const yearSection = (date: string, now?: number) =>
    calculate({ date }, 'en-US', now).sections.find(
      (section) => section.kind === 'stats' && section.title !== undefined,
    );

  it('shows the chosen calendar year in weeks', () => {
    expect(yearSection('2026-03-14')).toEqual({
      kind: 'stats',
      title: 'The year 2026',
      stats: [
        { label: 'ISO weeks', value: '53' },
        { label: 'In whole weeks', value: '52 weeks and 1 day' },
        { label: 'Days', value: '365' },
      ],
    });
    const leap = yearSection('2024-07-01');
    expect(leap?.kind === 'stats' && leap.stats.map((stat) => stat.value)).toEqual([
      '52',
      '52 weeks and 2 days',
      '366',
    ]);
  });

  it('uses the calendar year, not the week-year, of a date at a year’s edge', () => {
    // 1 January 2021 is in week 53 of 2020, but the year asked about is 2021.
    const edge = yearSection('2021-01-01');
    expect(edge?.kind === 'stats' && edge.title).toBe('The year 2021');
    expect(edge?.kind === 'stats' && edge.stats[0]?.value).toBe('52');
  });

  it('explains a long year, and says nothing extra for a short one', () => {
    expect(calculate({ date: '2026-06-01' }, 'en-US').sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: '2026 has 53 ISO weeks: it starts on a Thursday, so it holds 53 Thursdays, and each ISO week counts in the year of its Thursday.',
    });
    expect(calculate({ date: '2020-06-01' }, 'en-US').sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: '2020 has 53 ISO weeks: it is a leap year that starts on a Wednesday, so it holds 53 Thursdays, and each ISO week counts in the year of its Thursday.',
    });
    const short = calculate({ date: '2025-06-01' }, 'en-US').sections;
    expect(short.some((section) => section.kind === 'note')).toBe(false);
  });

  it('accepts an ISO week as the chosen date', () => {
    const week = yearSection('2032-W53');
    expect(week?.kind === 'stats' && week.stats[0]?.value).toBe('53');
  });
});

describe('calculate, an empty date', () => {
  const noon = (year: number, month: number, day: number) =>
    new Date(year, month - 1, day, 12).getTime();

  it('means today on the device clock', () => {
    const readout = calculate({ date: '' }, 'en-US', noon(2026, 12, 5));
    expect(readout.summary?.text).toBe('Today, Saturday, December 5, 2026, is in week 49 of 2026.');
    expect(stats('2026-12-05')).toEqual(['49', '2026', '339 of 365']);
    expect(readout.sections[0]).toEqual(calculate({ date: '2026-12-05' }, 'en-US').sections[0]);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: 'An empty date means today, as this device’s clock gives it.',
    });
  });

  it('treats spaces alone as empty, and follows the clock into a new year', () => {
    const readout = calculate({ date: '   ' }, 'en-US', noon(2027, 1, 1));
    expect(readout.summary?.text).toBe('Today, Friday, January 1, 2027, is in week 53 of 2026.');
    const year = readout.sections.find((section) => section.kind === 'stats' && section.title);
    expect(year?.kind === 'stats' && year.title).toBe('The year 2027');
  });

  it('adds no clock note when a date is given', () => {
    const readout = calculate({ date: '2026-12-05' }, 'en-US', noon(2020, 1, 1));
    expect(readout.summary?.text).toBe('Saturday, December 5, 2026 is in week 49 of 2026.');
    expect(JSON.stringify(readout)).not.toContain('clock');
  });

  it('still refuses what is not a date', () => {
    expect(() => calculate({ date: 'today' }, 'en-US')).toThrow('is not a date this tool can read');
  });
});

describe('review: weeks per year against known long years', () => {
  it('matches the published long years and the short ones between them', () => {
    for (const year of [2004, 2009, 2015, 2020, 2026, 2032, 2037]) {
      expect(calculate({ date: `${year}-06-15` }, 'en-US').sections).toContainEqual(
        expect.objectContaining({ kind: 'note', text: expect.stringContaining(`${year} has 53`) }),
      );
    }
    for (const year of [2021, 2022, 2023, 2024, 2025]) {
      expect(yearInWeeks(year).isoWeeks, String(year)).toBe(52);
    }
  });

  it('agrees with the last week of each year far from now', () => {
    // 28 December is always in the last ISO week of its year.
    for (const year of [1, 1582, 1600, 1752, 1900, 2400, 4000, 9998]) {
      const [last] = stats(`${String(year).padStart(4, '0')}-12-28`);
      expect(yearInWeeks(year).isoWeeks, String(year)).toBe(Number(last));
    }
  });
});

describe('review: an empty date around midnight on the device clock', () => {
  const local = (
    y: number,
    mo: number,
    d: number,
    h: number,
    mi: number,
    sec: number,
    ms: number,
  ) => new Date(y, mo - 1, d, h, mi, sec, ms).getTime();
  const title = (now: number) => {
    const year = calculate({ date: '' }, 'en-US', now).sections.find(
      (section) => section.kind === 'stats' && section.title,
    );
    return year?.kind === 'stats' ? year.title : undefined;
  };

  it('changes year exactly at local midnight, whatever the zone', () => {
    expect(title(local(2026, 12, 31, 23, 59, 59, 999))).toBe('The year 2026');
    expect(title(local(2027, 1, 1, 0, 0, 0, 0))).toBe('The year 2027');
    expect(
      calculate({ date: '' }, 'en-US', local(2026, 12, 31, 23, 59, 59, 999)).summary?.text,
    ).toBe('Today, Thursday, December 31, 2026, is in week 53 of 2026.');
  });
});

describe('review: a week typed in, at a year’s edge', () => {
  const title = (date: string) => {
    const year = calculate({ date }, 'en-US').sections.find(
      (section) => section.kind === 'stats' && section.title,
    );
    return year?.kind === 'stats' ? year.title : undefined;
  };

  it('describes the week-year that was typed, not the calendar year of its Monday', () => {
    // 2032-W01 starts on Monday 29 December 2031; the year asked about is 2032.
    expect(title('2032-W01')).toBe('The year 2032');
    expect(title('2026-W01-1')).toBe('The year 2026');
    expect(title('2020-W53-7')).toBe('The year 2020');
  });
});

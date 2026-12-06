import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { buildCalendar, MAX_EVENTS, parseEvents } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base = defaultValues(fields);
const build = (options: Partial<Options>, events = '') =>
  buildCalendar({ ...base, ...options }, parseEvents(events), 'en-US');

describe('parseEvents', () => {
  it('reads dated and yearly events, skipping blanks and comments', () => {
    expect(
      parseEvents(
        '2026-03-14 Dentist 9:30\n\n# a comment\n12-25 Christmas Day\r\n2026/7/4  Picnic 🎆 ',
      ),
    ).toEqual([
      { year: 2026, month: 3, day: 14, text: 'Dentist 9:30' },
      { year: undefined, month: 12, day: 25, text: 'Christmas Day' },
      { year: 2026, month: 7, day: 4, text: 'Picnic 🎆' },
    ]);
    expect(parseEvents('')).toEqual([]);
    expect(parseEvents('02-29 Leap day party')).toEqual([
      { year: undefined, month: 2, day: 29, text: 'Leap day party' },
    ]);
    expect(parseEvents('03-08 Международный женский день')[0]?.text).toBe(
      'Международный женский день',
    );
  });

  it('says which line is wrong and why', () => {
    expect(() => parseEvents('2026-03-14 Fine\nDentist on Tuesday')).toThrow(
      'Line 2: “Dentist on Tuesday” does not start with a date.',
    );
    expect(() => parseEvents('2026-02-29 Nope')).toThrow(
      'Line 1: 2026-02-29 is not a day in the calendar.',
    );
    expect(() => parseEvents('13-01 Nope')).toThrow('Line 1: 13-01 is not a day');
    expect(() => parseEvents('04-31 Nope')).toThrow('is not a day in the calendar');
    expect(() => parseEvents('0000-01-01 Nope')).toThrow('Use a year from 1 to 9999.');
    expect(() => parseEvents('2026-03-14')).toThrow('Line 1 has a date but no text after it.');
    expect(() => parseEvents(`2026-03-14 ${'x'.repeat(81)}`)).toThrow(
      'Line 1 is longer than 80 characters after the date.',
    );
    expect(parseEvents(`2026-03-14 ${'😀'.repeat(80)}`)).toHaveLength(1);
    expect(() => parseEvents('01-01 a\n'.repeat(MAX_EVENTS + 1))).toThrow(
      'Use at most 500 events.',
    );
    expect(parseEvents('01-01 a\n'.repeat(MAX_EVENTS))).toHaveLength(MAX_EVENTS);
  });
});

describe('buildCalendar', () => {
  it('lays out one month with events on their days', () => {
    const sheet = build(
      { year: 2026, month: '3' },
      '2026-03-14 Dentist\n03-14 Pi Day\n2025-03-14 Old',
    );
    expect(sheet.title).toBe('March 2026');
    expect(sheet.weekdays).toEqual([
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ]);
    const [march] = sheet.months;
    expect(march?.weeks).toHaveLength(6);
    expect(march?.weeks[0]?.cells.map((cell) => cell?.day ?? null)).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      1,
    ]);
    expect(march?.weeks[2]?.cells[5]).toEqual({ day: 14, events: ['Dentist', 'Pi Day'] });
    expect(march?.weeks.map((week) => week.isoWeek)).toEqual([9, 10, 11, 12, 13, 14]);
    expect(sheet.outside).toBe(1);
  });

  it('starts weeks on the chosen day', () => {
    const sunday = build({ year: 2026, month: '3', weekStart: 'sunday' });
    expect(sunday.weekdays[0]).toBe('Sunday');
    expect(sunday.months[0]?.weeks).toHaveLength(5);
    const saturday = build({ year: 2026, month: '3', weekStart: 'saturday' });
    expect(saturday.weekdaysShort).toEqual(['S', 'S', 'M', 'T', 'W', 'T', 'F']);
  });

  it('lays out a whole year and lists its events in date order', () => {
    const sheet = build(
      { view: 'year', year: 2024 },
      '12-25 Christmas\n2024-02-29 Leap\n01-01 New Year\n2025-01-01 Not this year',
    );
    expect(sheet.title).toBe('2024');
    expect(sheet.months).toHaveLength(12);
    expect(sheet.months.map((month) => month.title).slice(0, 3)).toEqual([
      'January',
      'February',
      'March',
    ]);
    expect(sheet.listed).toEqual([
      { month: 1, day: 1, text: 'New Year' },
      { month: 2, day: 29, text: 'Leap' },
      { month: 12, day: 25, text: 'Christmas' },
    ]);
    expect(sheet.outside).toBe(1);
    const days = sheet.months.flatMap((month) =>
      month.weeks.flatMap((week) => week.cells.filter(Boolean)),
    );
    expect(days).toHaveLength(366);
  });

  it('shows a yearly 29 February only in leap years', () => {
    expect(build({ view: 'year', year: 2026 }, '02-29 Leap').outside).toBe(1);
    expect(build({ view: 'year', year: 2028 }, '02-29 Leap').listed).toHaveLength(1);
  });

  it('works at the ends of the calendar and refuses years outside it', () => {
    expect(build({ year: 1, month: '1' }).months[0]?.weeks[0]?.cells[0]).toEqual({
      day: 1,
      events: [],
    });
    expect(build({ view: 'year', year: 9999 }).months[11]?.weeks.at(-1)?.cells).toContainEqual({
      day: 31,
      events: [],
    });
    expect(build({ year: 2026.7, month: '3' }).title).toBe('March 2026');
    expect(() => build({ year: 0 })).toThrow(s.badYear);
    expect(() => build({ year: 10_000 })).toThrow(s.badYear);
    expect(() => build({ year: Number.NaN })).toThrow(s.badYear);
  });
});

describe('strings', () => {
  it('agrees the verb with the number of events outside the calendar', () => {
    expect(s.shownEvents(2, 0)).toBe('2 events on this calendar.');
    expect(s.shownEvents(2, 1)).toBe('2 events on this calendar; 1 event falls outside it.');
    expect(s.shownEvents(1, 3)).toBe('1 event on this calendar; 3 events fall outside it.');
  });
});

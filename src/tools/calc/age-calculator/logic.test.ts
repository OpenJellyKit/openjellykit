import { describe, expect, it } from 'vitest';
import { formatDate, parseDate } from '@/engines/calendar-date';
import { age, calculate } from './logic';

const today = parseDate('2026-03-14');
const ageOf = (birth: string, asOf = '') => age({ birth, asOf }, today);

describe('age', () => {
  it('counts whole years, months and days', () => {
    expect(ageOf('1990-06-15')).toMatchObject({ years: 35, months: 8, days: 27 });
    expect(ageOf('1990-03-14')).toMatchObject({ years: 36, months: 0, days: 0, isBirthday: true });
    expect(ageOf('1990-03-15')).toMatchObject({ years: 35, months: 11, days: 27 });
    expect(ageOf('2026-03-14')).toMatchObject({ years: 0, totalDays: 0, isBirthday: true });
  });

  it('uses the “age on” date when given', () => {
    expect(ageOf('2000-01-01', '2018-01-01')).toMatchObject({ years: 18, totalDays: 6575 });
    expect(ageOf('2000-01-01', '2017-12-31').years).toBe(17);
    expect(ageOf('2000-01-01', '  ').on).toEqual(today);
  });

  it('finds the next birthday', () => {
    const result = ageOf('1990-06-15');
    expect(result.next && formatDate(result.next.date)).toBe('2026-06-15');
    expect(result.next).toMatchObject({ inDays: 93, turning: 36 });
    expect(ageOf('1990-03-15').next).toMatchObject({ inDays: 1, turning: 36 });
    expect(ageOf('1990-03-14').next).toMatchObject({ inDays: 365, turning: 37 });
  });

  it('places a 29 February birthday on 28 February in common years', () => {
    expect(ageOf('2000-02-29', '2001-02-28')).toMatchObject({ years: 1, isBirthday: true });
    expect(ageOf('2000-02-29', '2001-02-27').years).toBe(0);
    const next = ageOf('2000-02-29', '2027-03-01').next;
    expect(next && formatDate(next.date)).toBe('2028-02-29');
  });

  it('stops at the year 9999', () => {
    expect(ageOf('9990-01-01', '9999-06-01').next).toBeUndefined();
    expect(ageOf('0001-01-01', '9999-12-31').years).toBe(9998);
  });

  it('explains bad input', () => {
    expect(() => ageOf('2030-01-01')).toThrow(
      'The date of birth is after the date the age is worked out for.',
    );
    expect(() => ageOf('')).toThrow('Enter a date.');
    expect(() => ageOf('15/06/1990')).toThrow('is not a date this tool can read');
    expect(() => ageOf('1990-06-15', 'yesterday')).toThrow('is not a date this tool can read');
  });
});

describe('calculate', () => {
  it('summarises the age and the next birthday', () => {
    const readout = calculate({ birth: '1990-06-15', asOf: '' }, today, 'en-US');
    expect(readout.summary?.text).toBe('35 years, 8 months and 27 days old.');
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats).toEqual([
      { label: 'Age in years', value: '35' },
      { label: 'Next birthday', value: 'In 93 days', hint: 'Monday, June 15, 2026, turning 36' },
      { label: 'Days lived', value: '13,056' },
    ]);
  });

  it('marks a birthday and a leap-day birth', () => {
    const birthday = calculate({ birth: '1990-03-14', asOf: '' }, today, 'en-US');
    expect(birthday.summary).toEqual({ tone: 'ok', text: '36 years old. This is the birthday.' });
    const leap = calculate({ birth: '2004-02-29', asOf: '' }, today, 'en-US');
    expect(leap.sections.some((section) => section.kind === 'note')).toBe(true);
  });

  it('names the weekday of birth', () => {
    const readout = calculate({ birth: '1990-06-15', asOf: '' }, today, 'en-US');
    const rows = readout.sections.at(-1);
    expect(rows?.kind === 'rows' && rows.rows.at(-1)?.value).toBe('Friday');
  });
});

import { describe, expect, it } from 'vitest';
import { HOUR, MINUTE } from '@/engines/time-span';
import { defaultValues } from '@/lib/fields';
import { calculate, hoursMinutes, MAX_SHIFTS, parseShift, timeCard } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = { ...defaultValues(fields), overtime: 'none', rate: 0 };
const card = (shifts: string, extra: Partial<Inputs> = {}) =>
  timeCard({ ...base, shifts, ...extra });

describe('parseShift', () => {
  it('reads a day, two times and a break in minutes', () => {
    const shift = parseShift('Mon 9:00 17:30 30', 1, 0);
    expect(shift).toMatchObject({ label: 'Mon', start: 9 * HOUR, end: 17.5 * HOUR });
    expect(shift.workedMs).toBe(8 * HOUR);
  });

  it('reads am and pm, dashes, “to” and unit breaks', () => {
    expect(parseShift('9 am - 5:30 pm 1h', 1, 0).workedMs).toBe(7.5 * HOUR);
    expect(parseShift('Tuesday: 9:00 a.m. to 5:00 p.m., 0:45', 1, 0).workedMs).toBe(7.25 * HOUR);
    expect(parseShift('Wed 08:00–12:00', 1, 0).workedMs).toBe(4 * HOUR);
    expect(parseShift('Lundi 8:00 16:00 30', 1, 0).label).toBe('Lundi');
    expect(parseShift('木曜日 8:00 16:00', 1, 0).label).toBe('木曜日');
  });

  it('runs a shift past midnight when the time out is earlier', () => {
    const shift = parseShift('Fri 22:00 6:00 30', 1, 0);
    expect(shift.overnight).toBe(true);
    expect(shift.workedMs).toBe(7.5 * HOUR);
  });

  it('rounds clock times to the nearest step', () => {
    expect(parseShift('8:53 17:07', 1, 15).workedMs).toBe(8 * HOUR);
    expect(parseShift('8:52 17:08', 1, 15).workedMs).toBe(8.5 * HOUR);
    expect(parseShift('8:57 17:03', 1, 6).workedMs).toBe(8 * HOUR + 6 * MINUTE);
  });

  it('explains what is wrong with a line', () => {
    expect(() => parseShift('Mon 9:00', 3, 0)).toThrow('Line 3: “Mon 9:00” is not a shift.');
    expect(() => parseShift('Mon 9:00 17:00 30 40', 2, 0)).toThrow('Line 2:');
    expect(() => parseShift('25:00 17:00', 4, 0)).toThrow(
      'Line 4: “25:00” is not a time of day this tool can read.',
    );
    expect(() => parseShift('9:00 9:00', 5, 0)).toThrow(
      'Line 5: the time in and the time out are the same.',
    );
    expect(() => parseShift('9:00 10:00 60', 6, 0)).toThrow(
      'Line 6: the break is as long as the shift or longer.',
    );
    expect(() => parseShift('9:00 10:00 lunch', 7, 0)).toThrow('Line 7:');
  });
});

describe('timeCard', () => {
  it('totals the sample week with weekly overtime', () => {
    const result = timeCard(defaultValues(fields));
    expect(result.totalMs).toBe(40.25 * HOUR);
    expect(result.overtimeMs).toBe(0.25 * HOUR);
    expect(result.regularMs).toBe(40 * HOUR);
  });

  it('ignores blank and comment lines', () => {
    expect(card('\n# week 12\n  \nMon 9:00 17:00\n').shifts).toHaveLength(1);
  });

  it('counts daily overtime per labelled day, splitting shifts across one day', () => {
    const result = card('Mon 6:00 12:00\nMon 13:00 18:00\nTue 9:00 17:00\n9:00 19:00', {
      overtime: 'daily',
      dailyThreshold: 8,
    });
    expect(result.totalMs).toBe(29 * HOUR);
    expect(result.overtimeMs).toBe(5 * HOUR);
    expect(result.days.map((day) => day.label)).toEqual(['Mon', 'Tue', 'Shift 4']);
  });

  it('works out gross pay with an overtime multiplier', () => {
    const result = card('Mon 8:00 20:00', {
      overtime: 'daily',
      dailyThreshold: 8,
      rate: 20,
      multiplier: 1.5,
    });
    expect(result.pay).toEqual({ regular: 160, overtime: 120, total: 280 });
  });

  it('shows no pay without a rate, and no overtime when it is off', () => {
    const result = card('Mon 8:00 20:00');
    expect(result.pay).toBeUndefined();
    expect(result.overtimeMs).toBe(0);
  });

  it('refuses empty input and too many shifts', () => {
    expect(() => card('  \n ')).toThrow('Enter at least one shift.');
    const many = Array.from({ length: MAX_SHIFTS + 1 }, () => '9:00 17:00').join('\n');
    expect(() => card(many)).toThrow(`Enter at most ${MAX_SHIFTS} shifts.`);
    expect(card(many.split('\n').slice(0, MAX_SHIFTS).join('\n')).totalMs).toBe(
      MAX_SHIFTS * 8 * HOUR,
    );
  });

  it('does not treat a __proto__ label as anything special', () => {
    const result = card('__proto__ 9:00 17:00\n__proto__ 18:00 20:00', {
      overtime: 'daily',
      dailyThreshold: 8,
    });
    expect(result.days).toHaveLength(1);
    expect(result.overtimeMs).toBe(2 * HOUR);
  });
});

describe('calculate', () => {
  it('formats hours as h:mm and decimal', () => {
    expect(hoursMinutes(40.25 * HOUR)).toBe('40:15');
    expect(hoursMinutes(59.6 * 1000)).toBe('0:01');
    const readout = calculate(defaultValues(fields));
    expect(readout.summary?.text).toBe('40:15 worked over 5 shifts.');
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]?.hint).toBe('40.25 in decimal hours');
  });

  it('marks next-day times and explains overnight shifts', () => {
    const readout = calculate({ ...base, shifts: 'Sat 22:00 6:00' });
    const table = readout.sections[1];
    expect(table?.kind === 'table' && table.rows[0]).toEqual([
      'Sat',
      '22:00',
      '6:00 (next day)',
      '0 min',
      '8:00',
    ]);
    expect(readout.sections.some((section) => section.kind === 'note')).toBe(true);
  });
});

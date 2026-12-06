import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  computeSchedule,
  formatRun,
  formatUtc,
  scheduleReadout,
  shapeOf,
  withField,
  zoneIsKnown,
} from './logic';

const now = new Date('2026-03-06T12:00:00Z'); // a Friday
const iso = (dates: Date[]) => dates.map((date) => date.toISOString());
const schedule = (expression: string, extra: Partial<Parameters<typeof computeSchedule>[1]> = {}) =>
  computeSchedule(expression, { zone: 'UTC', count: 5, use24: true, now, ...extra });

describe('shapeOf', () => {
  it('accepts five fields, six with seconds, and shortcuts', () => {
    expect(shapeOf('30 9 * * 1-5')).toEqual({
      kind: 'fields',
      parts: ['30', '9', '*', '*', '1-5'],
      seconds: false,
    });
    expect(shapeOf('  0  */5 * * * *  ')).toMatchObject({ kind: 'fields', seconds: true });
    expect(shapeOf('@Daily')).toEqual({ kind: 'macro' });
  });

  it('explains what is wrong with the shape', () => {
    expect(() => shapeOf('   ')).toThrow('Enter a cron expression.');
    expect(() => shapeOf('* * *')).toThrow(
      'A cron expression has 5 fields, or 6 with seconds. This one has 3.',
    );
    expect(() => shapeOf('* * * * * * *')).toThrow('This one has 7.');
    expect(() => shapeOf('@reboot')).toThrow(
      '@reboot runs once when the machine starts, so it has no schedule to show.',
    );
  });
});

describe('withField', () => {
  it('replaces one field and keeps the others', () => {
    expect(withField('30 9 * * 1-5', 1, '18')).toBe('30 18 * * 1-5');
    expect(withField('0 30 9 * * *', 0, '15')).toBe('0 15 9 * * *');
    expect(withField('', 4, 'MON')).toBe('* * * * MON');
    expect(withField('@daily', 0, '5')).toBe('5 * * * *');
    expect(withField('1 2 3 4 5', 2, '  ')).toBe('1 2 * 4 5');
    expect(withField('1 2 3 4 5', 2, '1, 15')).toBe('1 2 1,15 4 5');
  });
});

describe('computeSchedule', () => {
  it('lists weekday runs in UTC', async () => {
    const result = await schedule('30 9 * * 1-5');
    expect(iso(result.runs)).toEqual([
      '2026-03-09T09:30:00.000Z',
      '2026-03-10T09:30:00.000Z',
      '2026-03-11T09:30:00.000Z',
      '2026-03-12T09:30:00.000Z',
      '2026-03-13T09:30:00.000Z',
    ]);
    expect(result.description).toContain('09:30');
    expect(result.description).toContain('Monday through Friday');
  });

  it('works in another zone, across a daylight-saving change', async () => {
    const result = await computeSchedule('30 2 * * *', {
      zone: 'America/New_York',
      count: 2,
      use24: true,
      now: new Date('2026-03-07T12:00:00Z'),
    });
    // 02:30 does not exist on 8 March in New York; that run happens at 03:30 EDT.
    expect(iso(result.runs)).toEqual(['2026-03-08T07:30:00.000Z', '2026-03-09T06:30:00.000Z']);
  });

  it('runs when either day field matches, as standard cron does', async () => {
    const result = await computeSchedule('0 0 15 * 1', {
      zone: 'UTC',
      count: 3,
      use24: true,
      now: new Date('2026-01-01T00:00:00Z'),
    });
    expect(iso(result.runs)).toEqual([
      '2026-01-05T00:00:00.000Z',
      '2026-01-12T00:00:00.000Z',
      '2026-01-15T00:00:00.000Z',
    ]);
  });

  it('supports seconds, names, L and shortcuts', async () => {
    expect(iso((await schedule('*/20 * * * * *', { count: 3 })).runs)).toEqual([
      '2026-03-06T12:00:20.000Z',
      '2026-03-06T12:00:40.000Z',
      '2026-03-06T12:01:00.000Z',
    ]);
    expect(iso((await schedule('0 8 * * MON', { count: 1 })).runs)).toEqual([
      '2026-03-09T08:00:00.000Z',
    ]);
    expect(iso((await schedule('0 18 L * *', { count: 2 })).runs)).toEqual([
      '2026-03-31T18:00:00.000Z',
      '2026-04-30T18:00:00.000Z',
    ]);
    expect(iso((await schedule('@yearly', { count: 1 })).runs)).toEqual([
      '2027-01-01T00:00:00.000Z',
    ]);
  });

  it('describes in 12-hour time when asked', async () => {
    expect((await schedule('30 21 * * *', { use24: false })).description).toContain('09:30 PM');
    expect((await schedule('30 21 * * *', { use24: true })).description).toContain('21:30');
  });

  it('clamps the number of runs', async () => {
    expect((await schedule('* * * * *', { count: 500 })).runs).toHaveLength(50);
    expect((await schedule('* * * * *', { count: 0 })).runs).toHaveLength(1);
  });

  it('refuses invalid and impossible expressions with a message', async () => {
    await expect(schedule('61 * * * *')).rejects.toThrow('This is not a valid cron expression.');
    await expect(schedule('61 * * * *')).rejects.toBeInstanceOf(ToolError);
    await expect(schedule('hello there you * *')).rejects.toThrow(
      'This is not a valid cron expression.',
    );
    await expect(schedule('0 0 31 2 *')).rejects.toThrow(
      'This expression never matches a real date, such as the 31st of February.',
    );
    await expect(schedule('ж ж ж ж ж')).rejects.toThrow(ToolError);
    await expect(schedule('__proto__ * * * *')).rejects.toThrow(ToolError);
    await expect(schedule('0 9 * * *', { zone: 'Nowhere/Atlantis' })).rejects.toThrow(
      'This browser does not know the time zone Nowhere/Atlantis.',
    );
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      computeSchedule('* * * * *', { count: 1, use24: true, now }, controller.signal),
    ).rejects.toThrow();
  });
});

describe('formatting', () => {
  it('formats a run in the zone and in UTC', () => {
    const date = new Date('2026-03-09T13:30:00Z');
    expect(formatRun(date, 'America/New_York', true, false)).toBe('Mon, 9 Mar 2026, 09:30');
    expect(formatRun(date, 'Asia/Kolkata', false, false)).toMatch(/^Mon, 9 Mar 2026, 07:00\s?pm$/i);
    expect(formatRun(date, 'UTC', true, true)).toBe('Mon, 9 Mar 2026, 13:30:00');
    expect(formatUtc(date, false)).toBe('2026-03-09 13:30');
    expect(formatUtc(date, true)).toBe('2026-03-09 13:30:00');
  });

  it('knows real zones', () => {
    expect(zoneIsKnown('Europe/Berlin')).toBe(true);
    expect(zoneIsKnown('Mars/Olympus')).toBe(false);
  });
});

describe('scheduleReadout', () => {
  it('shows the fields, the runs and the either-day note', async () => {
    const result = await schedule('0 0 15 * 1', { count: 3 });
    const readout = scheduleReadout(result, 'UTC', 'UTC', { count: 3, use24: true });
    expect(readout.summary?.tone).toBe('ok');
    const [fields, note, runs] = readout.sections;
    expect(fields?.kind === 'table' && fields.rows.map((row) => row[1])).toEqual([
      '0',
      '0',
      '15',
      '*',
      '1',
    ]);
    expect(note?.kind).toBe('note');
    expect(runs?.kind === 'table' && runs.rows).toHaveLength(3);
  });

  it('notes when fewer runs exist than asked', async () => {
    const result = await computeSchedule('0 0 29 2 *', {
      zone: 'UTC',
      count: 5,
      use24: true,
      now: new Date('2026-01-01T00:00:00Z'),
    });
    // Only runs within about five years are listed; the next leap day after 2028 is in 2032.
    expect(iso(result.runs)).toEqual(['2028-02-29T00:00:00.000Z']);
    const readout = scheduleReadout(result, 'UTC', 'UTC', { count: 5, use24: true });
    expect(readout.sections.at(-1)).toMatchObject({ kind: 'note' });
  });
});

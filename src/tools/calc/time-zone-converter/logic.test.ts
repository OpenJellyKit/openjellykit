import { describe, expect, it } from 'vitest';
import { convert, inDaylightSaving, meetingPlanner, nowIn } from './logic';
import type { Options } from './options';

const base: Options = {
  date: '2026-07-01',
  time: '09:00',
  from: 'America/New_York',
  to1: 'Europe/London',
  to2: 'Asia/Tokyo',
  to3: 'none',
  workStart: 9,
  workEnd: 17,
};

function rowsOf(options: Options) {
  const section = convert(options).sections[0];
  if (section?.kind !== 'rows') throw new Error('expected rows');
  return section.rows;
}

describe('convert', () => {
  it('converts a summer morning in New York', () => {
    const readout = convert(base);
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: '09:00 in New York is 14:00 in London and 22:00 in Tokyo.',
    });
    const rows = rowsOf(base);
    expect(rows.map((row) => row.value)).toEqual([
      'Wed 2026-07-01, 09:00',
      'Wed 2026-07-01, 14:00',
      'Wed 2026-07-01, 22:00',
    ]);
    expect(rows[0]?.hint).toBe('UTC−04:00 · daylight saving time');
    expect(rows[1]?.hint).toBe('UTC+01:00 · +5 h vs source · daylight saving time');
    expect(rows[2]?.hint).toBe('UTC+09:00 · +13 h vs source');
  });

  it('crosses the date line and handles odd offsets', () => {
    const rows = rowsOf({
      ...base,
      date: '2026-01-15',
      time: '20:00',
      from: 'America/Los_Angeles',
      to1: 'Asia/Kathmandu',
      to2: 'Pacific/Kiritimati',
      to3: 'UTC',
    });
    expect(rows.map((row) => row.value)).toEqual([
      'Thu 2026-01-15, 20:00',
      'Fri 2026-01-16, 09:45',
      'Fri 2026-01-16, 18:00',
      'Fri 2026-01-16, 04:00',
    ]);
    expect(rows[1]?.hint).toBe('UTC+05:45 · +13:45 h vs source');
  });

  it('explains a time skipped by the spring clock change', () => {
    const readout = convert({ ...base, date: '2026-03-08', time: '02:30' });
    expect(readout.summary?.tone).toBe('warn');
    expect(readout.summary?.text).toContain('02:30 does not exist in New York');
    expect(readout.summary?.text).toContain('03:30');
  });

  it('explains a time repeated by the autumn clock change', () => {
    const readout = convert({ ...base, date: '2026-10-25', time: '01:30', from: 'Europe/London' });
    expect(readout.summary?.text).toBe(
      '01:30 happens twice in London that day because the clocks go back. The first occurrence is shown; the second is an hour later.',
    );
  });

  it('summarises a single zone without targets', () => {
    const readout = convert({ ...base, to1: 'UTC', to2: 'none' });
    expect(readout.summary?.text).toBe('09:00 in New York is 13:00 in UTC.');
    expect(rowsOf({ ...base, to1: 'America/New_York' })[1]?.hint).toContain('same as source');
  });

  it('refuses bad input with the reason', () => {
    expect(() => convert({ ...base, date: '2026-02-30' })).toThrow('not a day in the calendar');
    expect(() => convert({ ...base, time: '25:00' })).toThrow('is not a time of day');
    expect(() => convert({ ...base, workStart: 17, workEnd: 9 })).toThrow(
      'The working day must end after it starts.',
    );
    expect(() => convert({ ...base, workEnd: Number.NaN })).toThrow('must end after');
    expect(() => convert({ ...base, from: 'Nowhere/Atlantis' })).toThrow(
      '“Nowhere/Atlantis” is not a time zone this browser knows.',
    );
  });
});

describe('meetingPlanner', () => {
  it('lists 24 hours and counts who is working', () => {
    const rows = meetingPlanner(
      'America/New_York',
      ['Europe/London'],
      { year: 2026, month: 7, day: 1 },
      9,
      17,
    );
    expect(rows).toHaveLength(24);
    expect(rows[9]).toEqual({ cells: ['09:00', '14:00'], working: 2 });
    expect(rows[0]).toEqual({ cells: ['00:00', '05:00'], working: 0 });
    expect(rows[20]?.cells[1]).toBe('01:00 (+1 day)');
  });

  it('has 23 and 25 rows on clock-change days', () => {
    const date = (month: number, day: number) => ({ year: 2026, month, day });
    expect(meetingPlanner('America/New_York', [], date(3, 8), 9, 17)).toHaveLength(23);
    expect(meetingPlanner('America/New_York', [], date(11, 1), 9, 17)).toHaveLength(25);
  });

  it('marks earlier days and ignores weekends', () => {
    // 2026-07-04 is a Saturday.
    const rows = meetingPlanner(
      'Asia/Tokyo',
      ['America/Los_Angeles'],
      { year: 2026, month: 7, day: 4 },
      9,
      17,
    );
    expect(rows[10]?.cells).toEqual(['10:00', '18:00 (−1 day)']);
    expect(rows.every((row) => row.working <= 1)).toBe(true);
    expect(rows[10]?.working).toBe(0);
  });
});

describe('helpers', () => {
  it('detects daylight saving in both hemispheres', () => {
    expect(inDaylightSaving('Australia/Sydney', Date.UTC(2026, 0, 15))).toBe(true);
    expect(inDaylightSaving('Australia/Sydney', Date.UTC(2026, 6, 15))).toBe(false);
    expect(inDaylightSaving('Asia/Tokyo', Date.UTC(2026, 6, 15))).toBe(false);
  });

  it('reads the current time in a zone', () => {
    expect(nowIn('Asia/Kolkata', Date.UTC(2026, 11, 31, 20, 0))).toEqual({
      date: '2027-01-01',
      time: '01:30',
    });
  });
});

describe('review probes', () => {
  it('plans a day whose midnight the clocks skip', () => {
    // Havana springs forward at 00:00 on 2026-03-08, so the day starts at 01:00.
    const rows = meetingPlanner('America/Havana', ['UTC'], { year: 2026, month: 3, day: 8 }, 9, 17);
    expect(rows).toHaveLength(23);
    expect(rows[0]?.cells).toEqual(['01:00', '05:00']);
  });

  it('writes a fractional working hour as a real clock time', () => {
    const note = convert({ ...base, workStart: 8.999, workEnd: 17.5 }).sections.at(-1);
    expect(note?.kind === 'note' && note.text).not.toMatch(/:60/);
  });

  it('accepts the same zone twice without breaking', () => {
    expect(rowsOf({ ...base, to1: 'Asia/Tokyo', to2: 'Asia/Tokyo' })).toHaveLength(3);
  });
});

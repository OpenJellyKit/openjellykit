import { describe, expect, it } from 'vitest';
import { clock, paceReadout, raceDistance, riegel, solveRun } from './logic';
import type { Options } from './options';

const base: Options = {
  solve: 'pace',
  distance: 10,
  distanceUnit: 'km',
  time: '50:00',
  pace: '5:00',
  paceUnit: 'km',
};

function stat(options: Options, index: number) {
  const first = paceReadout(options).sections[0];
  if (first?.kind !== 'stats') throw new Error('stats');
  return first.stats[index]?.value;
}

describe('solveRun', () => {
  it('works out pace from distance and time', () => {
    const readout = paceReadout(base);
    expect(readout.summary?.text).toBe('Pace: 05:00 per km.');
    expect(stat(base, 1)).toBe('08:03');
    const rows = readout.sections[1];
    expect(rows?.kind === 'rows' && rows.rows.map((row) => [row.value, row.hint])).toEqual([
      ['10 km', '6.21 mi'],
      ['12 km/h', '7.46 mph'],
    ]);
  });

  it('works out time from pace and distance, in miles', () => {
    const run = solveRun({
      ...base,
      solve: 'time',
      distance: 26.2,
      distanceUnit: 'mi',
      pace: '9:09',
      paceUnit: 'mi',
    });
    expect(clock(run.timeMs)).toBe('3:59:44');
  });

  it('works out distance from time and pace', () => {
    const readout = paceReadout({ ...base, solve: 'distance', time: '1:00:00', pace: '4:00' });
    expect(readout.summary?.text).toBe('Distance: 15 km.');
    const miles = paceReadout({
      ...base,
      solve: 'distance',
      time: '1:00:00',
      pace: '4:00',
      distanceUnit: 'mi',
    });
    expect(miles.summary?.text).toBe('Distance: 9.32 mi.');
  });

  it('takes a bare number as minutes', () => {
    expect(solveRun({ ...base, time: '50' }).timeMs).toBe(3_000_000);
  });

  it('refuses impossible runs with a reason', () => {
    expect(() => solveRun({ ...base, distance: 0 })).toThrow('Enter a distance greater than zero.');
    expect(() => solveRun({ ...base, distance: Number.NaN })).toThrow('greater than zero');
    expect(() => solveRun({ ...base, distance: 1001 })).toThrow('Use a distance up to 1,000 km');
    expect(() => solveRun({ ...base, time: '0:00' })).toThrow(
      'The finish time must be more than zero.',
    );
    expect(() => solveRun({ ...base, solve: 'time', pace: '0' })).toThrow(
      'The pace must be more than zero.',
    );
    expect(() => solveRun({ ...base, time: 'fast' })).toThrow('“fast” is not a duration.');
    expect(() =>
      solveRun({ ...base, solve: 'distance', time: '9999:00:00', pace: '0:01' }),
    ).toThrow('Use a distance up to 1,000 km');
  });
});

describe('predictions', () => {
  it('applies Riegel', () => {
    expect(clock(riegel(20 * 60_000, 5, 10))).toBe('41:42');
    expect(riegel(1000, 5, 5)).toBe(1000);
  });

  it('lists the standard races', () => {
    const table = paceReadout(base).sections.find((section) => section.kind === 'table');
    if (table?.kind !== 'table') throw new Error('table');
    expect(table.rows.map((row) => row[0])).toEqual([
      '1 mile',
      '5K',
      '10K',
      'Half marathon',
      'Marathon',
    ]);
    expect(table.rows[2]).toEqual(['10K', '50:00', '05:00', '08:03']);
    const marathon = 50 * 60_000 * 4.2195 ** 1.06;
    expect(table.rows[4]?.[1]).toBe(clock(marathon));
  });

  it('converts race distances to the form unit', () => {
    expect(raceDistance(42.195, 'mi')).toBe(26.2188);
    expect(raceDistance(5, 'km')).toBe(5);
  });
});

describe('review probes', () => {
  it('lets phones type the colon in times and paces', async () => {
    const { fields } = await import('./options');
    // iOS answers inputMode "decimal" with a digits-and-point keypad that has no colon key.
    expect(fields.time.inputMode).not.toBe('decimal');
    expect(fields.pace.inputMode).not.toBe('decimal');
  });

  it('handles a huge time and refuses non-ASCII digits', () => {
    expect(paceReadout({ ...base, time: '9999:00:00' }).summary).toBeDefined();
    expect(() => solveRun({ ...base, time: '10001:00:00' })).toThrow();
    expect(() => solveRun({ ...base, time: '٥٠:٠٠' })).toThrow();
  });
});

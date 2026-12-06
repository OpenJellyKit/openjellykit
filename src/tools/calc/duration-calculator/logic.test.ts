import { describe, expect, it } from 'vitest';
import { HOUR, MINUTE } from '@/engines/time-span';
import { calculate, sumDurations } from './logic';
import type { Inputs } from './options';
import { s } from './strings';

const sum = (entries: string, bare: Inputs['bare'] = 'minutes') =>
  sumDurations({ entries, bare }).totalMs;

describe('sumDurations', () => {
  it('adds the sample to 6:25:30', () => {
    expect(sum(s.sample)).toBe(6 * HOUR + 25 * MINUTE + 30_000);
  });

  it('subtracts lines that start with a minus and skips blank lines', () => {
    expect(sum('2h\n\n   \n-30m')).toBe(90 * MINUTE);
    expect(sum('10m\n-1h')).toBe(-50 * MINUTE);
    expect(sum('1:00\n-1:00')).toBe(0);
  });

  it('reads bare numbers in the chosen unit', () => {
    expect(sum('90', 'seconds')).toBe(90_000);
    expect(sum('90', 'minutes')).toBe(90 * MINUTE);
    expect(sum('1.5', 'hours')).toBe(90 * MINUTE);
  });

  it('stays exact over many decimal entries', () => {
    expect(sum(Array.from({ length: 300 }, () => '0.1s').join('\n'))).toBe(30_000);
  });

  it('records each line with its running total', () => {
    expect(sumDurations({ entries: '1h\n\n30m', bare: 'minutes' }).lines).toEqual([
      { line: 1, text: '1h', ms: HOUR, running: HOUR },
      { line: 3, text: '30m', ms: 30 * MINUTE, running: 90 * MINUTE },
    ]);
  });

  it('names the line that is wrong', () => {
    expect(() => sum('1h\n2 parsecs')).toThrow(
      'Line 2: “parsecs” is not a unit of time this tool knows.',
    );
    expect(() => sum('1h\nlunch')).toThrow('Line 2: “lunch” is not a duration this tool can read.');
    expect(() => sum('')).toThrow('Enter at least one duration.');
    expect(() => sum('\n  \n')).toThrow('Enter at least one duration.');
    expect(() => sum(Array.from({ length: 301 }, () => '1s').join('\n'))).toThrow(
      'Use at most 300 lines.',
    );
    expect(() => sum(Array.from({ length: 300 }, () => '1000000000000s').join('\n'))).toThrow(
      'The total is longer than this tool can add up',
    );
  });
});

describe('calculate', () => {
  it('shows the total in every format', () => {
    const readout = calculate({ entries: s.sample, bare: 'minutes' });
    expect(readout.summary?.text).toBe('Total 6:25:30 (6 hours 25 minutes 30 seconds).');
    const [stats, formats, table] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '6:25:30',
      '6.425',
      '385.5',
      '23,130',
    ]);
    expect(formats?.kind === 'rows' && formats.rows[0]?.value).toBe('PT6H25M30S');
    expect(table?.kind === 'table' && table.rows[3]).toEqual(['4', '-15m', '-0:15:00', '4:20:00']);
  });

  it('writes negative and sub-second totals', () => {
    expect(calculate({ entries: '-90s', bare: 'minutes' }).summary?.text).toBe(
      'Total -0:01:30 (minus 1 minute 30 seconds).',
    );
    expect(calculate({ entries: '1.25s', bare: 'minutes' }).summary?.text).toBe(
      'Total 0:00:01.250 (1 second 250 milliseconds).',
    );
    expect(calculate({ entries: '0', bare: 'minutes' }).summary?.text).toBe(
      'Total 0:00:00 (0 seconds).',
    );
    expect(calculate({ entries: '3d 4h', bare: 'minutes' }).summary?.text).toBe(
      'Total 76:00:00 (3 days 4 hours).',
    );
  });
});

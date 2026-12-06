import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { averages, calculate, MAX_VALUES, parseNumbers } from './logic';
import { MAX_CHARS } from './options';

function thrown(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

function stat(readout: Readout, label: string) {
  for (const section of readout.sections) {
    if (section.kind !== 'stats') continue;
    const found = section.stats.find((entry) => entry.label === label);
    if (found) return found;
  }
  return undefined;
}

function row(readout: Readout, label: string) {
  for (const section of readout.sections) {
    if (section.kind !== 'rows') continue;
    const found = section.rows.find((entry) => entry.label === label);
    if (found) return found;
  }
  return undefined;
}

describe('parseNumbers', () => {
  it('splits on commas, semicolons, spaces, tabs and new lines', () => {
    expect(parseNumbers('1, 2;3 4\t5\n6\r\n7,,8')).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('reads signs, decimals, leading points and exponents', () => {
    expect(parseNumbers('-3.5 +4 .25 7. 2e3 1E-2')).toEqual([-3.5, 4, 0.25, 7, 2000, 0.01]);
  });

  it('accepts the typographic minus sign', () => {
    expect(parseNumbers('−4.5, 2')).toEqual([-4.5, 2]);
  });

  it('treats a comma as a separator, never as a decimal or thousands mark', () => {
    expect(parseNumbers('1,200')).toEqual([1, 200]);
  });

  it('ignores Unicode whitespace such as no-break and ideographic spaces', () => {
    expect(parseNumbers('1 2　3')).toEqual([1, 2, 3]);
  });

  it('returns nothing for empty or blank input', () => {
    expect(parseNumbers('')).toEqual([]);
    expect(parseNumbers('  \n\t ,; ')).toEqual([]);
  });

  it('names the first item that is not a number, and its position', () => {
    const error = thrown(() => parseNumbers('4, 8, $15, 16'));
    expect(error.message).toBe('Item 3, “$15”, is not a number.');
    expect(error.detail).toMatch(/Remove units, currency signs and thousands separators/);
  });

  it('rejects words, units, hex, Infinity and NaN', () => {
    for (const bad of ['ten', '5kg', '0x10', 'Infinity', 'NaN', '1e999', '--1', '1.2.3', '١٢']) {
      expect(() => parseNumbers(bad), bad).toThrow(ToolError);
    }
  });

  it('shortens a long bad item and keeps emoji whole', () => {
    const error = thrown(() => parseNumbers(`1 ${'😀'.repeat(30)}`));
    expect(error.message).toBe(`Item 2, “${'😀'.repeat(24)}…”, is not a number.`);
  });

  it('refuses more values than it can take', () => {
    expect(parseNumbers('1 '.repeat(MAX_VALUES))).toHaveLength(MAX_VALUES);
    expect(thrown(() => parseNumbers('1 '.repeat(MAX_VALUES + 1))).message).toBe(
      'This tool takes up to 100,000 numbers at once.',
    );
  });
});

describe('averages', () => {
  it('matches values worked out by hand', () => {
    const result = averages([72, 85, 91, 85, 64, 78, 85, 90, 69, 88]);
    expect(result.count).toBe(10);
    expect(result.sum).toBe(807);
    expect(result.mean).toBe(80.7);
    // Sorted: 64 69 72 78 85 85 85 88 90 91. Middle two are both 85.
    expect(result.median).toBe(85);
    expect(result.medianPositions).toEqual([5, 6]);
    expect(result.modes).toEqual([85]);
    expect(result.modeCount).toBe(3);
    expect(result.min).toBe(64);
    expect(result.max).toBe(91);
    expect(result.range).toBe(27);
  });

  it('takes the middle value of an odd-sized list', () => {
    const result = averages([9, 1, 5]);
    expect(result.median).toBe(5);
    expect(result.medianPositions).toEqual([2]);
  });

  it('averages the two middle values of an even-sized list', () => {
    expect(averages([1, 2, 3, 4]).median).toBe(2.5);
    expect(averages([-5, 10]).median).toBe(2.5);
  });

  it('handles a single value', () => {
    const result = averages([42]);
    expect(result).toMatchObject({ count: 1, sum: 42, mean: 42, median: 42, range: 0 });
    expect(result.modes).toEqual([]);
  });

  it('reports every mode when several tie', () => {
    const result = averages([3, 1, 3, 2, 1, 4]);
    expect(result.modes).toEqual([1, 3]);
    expect(result.modeCount).toBe(2);
  });

  it('reports no mode when every value is equally common', () => {
    expect(averages([1, 2, 3]).modes).toEqual([]);
    expect(averages([1, 1, 2, 2]).modes).toEqual([]);
  });

  it('reports the one value of a list that repeats only it', () => {
    expect(averages([5, 5, 5]).modes).toEqual([5]);
  });

  it('treats zero and negative zero as the same value', () => {
    const result = averages([0, -0, 1]);
    expect(result.modes).toEqual([0]);
    expect(Object.is(result.min, 0)).toBe(true);
  });

  it('averages negatives and decimals exactly', () => {
    const result = averages([-1.1, -2.2, 3.3]);
    expect(result.sum).toBe(0);
    expect(result.mean).toBe(0);
  });

  it('keeps every digit of a fifteen-digit value', () => {
    const result = averages(parseNumbers('1234567890123 1 123456789012345'));
    expect(result.min).toBe(1);
    expect(result.median).toBe(1234567890123);
    expect(result.max).toBe(123456789012345);
    expect(result.sum).toBe(124691356902469);
  });

  it('handles huge values that cancel out', () => {
    const result = averages([1e308, -1e308, 1e308]);
    expect(result.sum).toBe(1e308);
    expect(result.mean).toBe(3.33333333333333e307);
    expect(result.median).toBe(1e308);
  });

  it('removes the noise left by cancelling decimals', () => {
    expect(averages([0.3, -0.1, -0.2]).sum).toBe(0);
    expect(averages([1.15, 1.25]).median).toBe(1.2);
    expect(averages([0.1, 0.7]).range).toBe(0.6);
  });

  it('keeps very small values exactly', () => {
    const result = averages([1e-12, 3e-12]);
    expect(result.sum).toBe(4e-12);
    expect(result.mean).toBe(2e-12);
  });

  it('refuses a total too large to represent', () => {
    const error = thrown(() => averages([1e308, 1e308]));
    expect(error.message).toBe('The numbers are too large to add together.');
  });

  it('refuses an empty list', () => {
    const error = thrown(() => averages([]));
    expect(error.message).toBe('Enter at least one number.');
  });

  it('handles the largest list quickly and correctly', () => {
    const values = Array.from({ length: MAX_VALUES }, (_, index) => index + 1);
    const started = performance.now();
    const result = averages(values);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(result.sum).toBe((MAX_VALUES * (MAX_VALUES + 1)) / 2);
    expect(result.mean).toBe(50_000.5);
    expect(result.median).toBe(50_000.5);
    expect(result.modes).toEqual([]);
  });
});

describe('calculate', () => {
  it('leads with the mean, median and mode', () => {
    const readout = calculate({
      numbers: '72, 85, 91, 85, 64, 78, 85, 90, 69, 88',
      decimals: 'auto',
    });
    expect(stat(readout, 'Mean (average)')?.value).toBe('80.7');
    expect(stat(readout, 'Median')?.value).toBe('85');
    expect(stat(readout, 'Mode')).toEqual({ label: 'Mode', value: '85', hint: 'Appears 3 times' });
    expect(stat(readout, 'Count')?.value).toBe('10');
    expect(stat(readout, 'Sum')?.value).toBe('807');
    expect(row(readout, 'Range')?.value).toBe('27');
    expect(row(readout, 'Mean')?.value).toBe('807 ÷ 10 = 80.7');
    expect(row(readout, 'Median')?.value).toBe(
      'Halfway between the two middle values of the sorted list (positions 5 and 6).',
    );
  });

  it('rounds the averages to the chosen places', () => {
    const readout = calculate({ numbers: '1 2 2', decimals: '2' });
    expect(stat(readout, 'Mean (average)')?.value).toBe('1.67');
    expect(stat(readout, 'Median')?.value).toBe('2.00');
  });

  it('says when there is no mode', () => {
    const readout = calculate({ numbers: '1 2 3', decimals: 'auto' });
    expect(stat(readout, 'Mode')).toMatchObject({ value: 'None' });
    expect(row(readout, 'Median')?.value).toBe('The middle value of the sorted list (position 2).');
  });

  it('lists at most ten modes', () => {
    const numbers = `${Array.from({ length: 12 }, (_, index) => `${index} ${index}`).join(' ')} 99`;
    const readout = calculate({ numbers, decimals: 'auto' });
    expect(stat(readout, 'Mode')?.value).toBe('0, 1, 2, 3, 4, 5, 6, 7, 8, 9 and 2 more');
  });

  it('warns when the list reached the length limit', () => {
    const numbers = '1 '.repeat(MAX_CHARS / 2);
    const readout = calculate({ numbers, decimals: 'auto' });
    expect(readout.sections[0]).toEqual({
      kind: 'note',
      tone: 'warn',
      text: 'The list reached the 200,000-character limit, so anything after that was cut off.',
    });
  });

  it('asks for numbers when the box is empty', () => {
    expect(() => calculate({ numbers: '   ', decimals: 'auto' })).toThrow(
      'Enter at least one number.',
    );
  });
});

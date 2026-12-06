import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { calculate, MAX_ITEMS, parseItems, ROWS_SHOWN, weightedAverage, type Item } from './logic';
import { MAX_CHARS } from './options';
import { s } from './strings';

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

function table(readout: Readout) {
  const found = readout.sections.find((section) => section.kind === 'table');
  return found?.kind === 'table' ? found : undefined;
}

const pairs = (...list: [number, number][]): Item[] =>
  list.map(([value, weight], index) => ({ label: '', line: index + 1, value, weight }));

describe('parseItems', () => {
  it('reads a name, a value and a weight from each line', () => {
    expect(parseItems('Calculus 88 4\nStudio art 95 1')).toEqual([
      { label: 'Calculus', line: 1, value: 88, weight: 4 },
      { label: 'Studio art', line: 2, value: 95, weight: 1 },
    ]);
  });

  it('accepts tabs, commas and semicolons, Windows and old Mac line endings', () => {
    expect(parseItems('A\t1\t2\r\nB,3,4\rC; 5; 6').map((item) => item.value)).toEqual([1, 3, 5]);
  });

  it('accepts lines with no name and percent signs on either number', () => {
    expect(parseItems('85 40%\n90% 60')).toEqual([
      { label: '', line: 1, value: 85, weight: 40 },
      { label: '', line: 2, value: 90, weight: 60 },
    ]);
  });

  it('keeps names in any script, emoji included', () => {
    expect(parseItems('Mathématiques 15 3\n数学 12 2\n🎨 Art 18 1').map((i) => i.label)).toEqual([
      'Mathématiques',
      '数学',
      '🎨 Art',
    ]);
  });

  it('skips blank lines and a first line with no digits, and counts lines as written', () => {
    expect(parseItems('\nCourse, Grade, Credits\n\nMath 90 3')).toEqual([
      { label: 'Math', line: 4, value: 90, weight: 3 },
    ]);
  });

  it('splits on tabs, semicolons or commas before spaces, so names may hold spaces', () => {
    expect(parseItems('Studio art\t95\t1\nCS 101; 88; 4\nOld  English , 70 , 2')).toEqual([
      { label: 'Studio art', line: 1, value: 95, weight: 1 },
      { label: 'CS 101', line: 2, value: 88, weight: 4 },
      { label: 'Old English', line: 3, value: 70, weight: 2 },
    ]);
  });

  it('allows a name with digits in it as long as it has a word', () => {
    expect(parseItems('CS 101 88 4')[0]).toMatchObject({ label: 'CS 101', value: 88, weight: 4 });
  });

  it('returns nothing for empty input', () => {
    expect(parseItems('')).toEqual([]);
    expect(parseItems(' \n\t\n')).toEqual([]);
  });

  it('does not skip a later line that has no digits', () => {
    const error = thrown(() => parseItems('Math 90 3\nEnglish'));
    expect(error.message).toBe('Line 2 needs a value followed by a weight.');
  });

  it('refuses a line with a single number or a word where a number should be', () => {
    expect(thrown(() => parseItems('90')).message).toBe(
      'Line 1 needs a value followed by a weight.',
    );
    expect(thrown(() => parseItems('Math 90 three')).message).toBe(
      'Line 1 needs a value followed by a weight.',
    );
    expect(thrown(() => parseItems('Math 1,200 3')).message).toBe(
      'Line 1 needs a value followed by a weight.',
    );
  });

  it('refuses three bare numbers on a line', () => {
    const error = thrown(() => parseItems('1 2 3'));
    expect(error.message).toBe(
      'Line 1 has more than two numbers, so its value and weight are unclear.',
    );
  });

  it('refuses a negative weight but allows a negative value and a zero weight', () => {
    expect(thrown(() => parseItems('A 5 2\nB 4 -1')).message).toBe(
      'The weight on line 2 is negative.',
    );
    expect(parseItems('A -5 0')[0]).toMatchObject({ value: -5, weight: 0 });
    expect(Object.is(parseItems('A 1 -0')[0]?.weight, 0)).toBe(true);
  });

  it('refuses more items than it can take', () => {
    expect(parseItems('1 1\n'.repeat(MAX_ITEMS))).toHaveLength(MAX_ITEMS);
    expect(thrown(() => parseItems('1 1\n'.repeat(MAX_ITEMS + 1))).message).toBe(
      'This tool takes up to 50,000 items at once.',
    );
  });

  it('keeps a name of __proto__ as plain text', () => {
    expect(parseItems('__proto__ 1 1')[0]?.label).toBe('__proto__');
  });
});

describe('weightedAverage', () => {
  it('matches a grade point average worked out by hand', () => {
    // (88×4 + 92×3 + 79×3 + 85×2 + 95×1) / 13 = 1130 / 13
    const result = weightedAverage(pairs([88, 4], [92, 3], [79, 3], [85, 2], [95, 1]));
    expect(result.weightedSum).toBe(1130);
    expect(result.totalWeight).toBe(13);
    expect(result.mean).toBe(86.9230769230769);
    expect(result.plainMean).toBe(87.8);
    expect(result.count).toBe(5);
  });

  it('weights percentages that add to 100', () => {
    // 0.2×70 + 0.3×80 + 0.5×90 = 14 + 24 + 45
    expect(weightedAverage(pairs([70, 20], [80, 30], [90, 50])).mean).toBe(83);
  });

  it('equals the plain mean when every weight is the same', () => {
    const result = weightedAverage(pairs([1, 2.5], [2, 2.5], [6, 2.5]));
    expect(result.mean).toBe(3);
    expect(result.mean).toBe(result.plainMean);
  });

  it('keeps every digit of a thirteen-digit value', () => {
    const result = weightedAverage(pairs([1234567890123, 1], [1, 1]));
    expect(result.weightedSum).toBe(1234567890124);
    expect(result.mean).toBe(617283945062);
  });

  it('works with decimal weights without binary noise', () => {
    // 0.1×0.1 + 0.2×0.2 = 0.05, over a weight of 0.3
    const result = weightedAverage(pairs([0.1, 0.1], [0.2, 0.2]));
    expect(result.weightedSum).toBe(0.05);
    expect(result.totalWeight).toBe(0.3);
    expect(result.mean).toBe(0.166666666666667);
  });

  it('removes the noise left when weighted values cancel', () => {
    expect(weightedAverage(pairs([1.1, 1], [2.2, 1], [-3.3, 1])).mean).toBe(0);
  });

  it('ignores items with a weight of zero', () => {
    expect(weightedAverage(pairs([100, 0], [50, 1])).mean).toBe(50);
  });

  it('always lies between the smallest and largest value', () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    for (let round = 0; round < 200; round += 1) {
      const list: [number, number][] = Array.from({ length: 1 + Math.floor(next() * 20) }, () => [
        Math.round((next() - 0.5) * 2000) / 10,
        Math.round(next() * 100) / 10 + 0.1,
      ]);
      const values = list.map(([value]) => value);
      const { mean } = weightedAverage(pairs(...list));
      expect(mean).toBeGreaterThanOrEqual(Math.min(...values));
      expect(mean).toBeLessThanOrEqual(Math.max(...values));
    }
  });

  it('refuses weights that add up to zero', () => {
    const error = thrown(() => weightedAverage(pairs([5, 0], [6, 0])));
    expect(error.message).toBe('The weights add up to zero.');
  });

  it('refuses totals too large to represent', () => {
    expect(thrown(() => weightedAverage(pairs([1e200, 1e200]))).message).toBe(
      'The numbers are too large to work with.',
    );
    expect(thrown(() => weightedAverage(pairs([1, 1e308], [1, 1e308]))).message).toBe(
      'The numbers are too large to work with.',
    );
  });

  it('refuses an empty list', () => {
    expect(thrown(() => weightedAverage([])).message).toBe(
      'Enter at least one value and its weight.',
    );
  });

  it('handles the largest list quickly', () => {
    const list = Array.from({ length: MAX_ITEMS }, (_, index): [number, number] => [index + 1, 1]);
    const started = performance.now();
    const result = weightedAverage(pairs(...list));
    expect(performance.now() - started).toBeLessThan(1000);
    expect(result.mean).toBe((MAX_ITEMS + 1) / 2);
  });
});

describe('calculate', () => {
  it('shows the sample as a weighted grade average', () => {
    const readout = calculate({ pairs: s.sample, decimals: 'auto' });
    expect(stat(readout, 'Weighted average')?.value).toBe('86.9230769230769');
    expect(stat(readout, 'Total weight')?.value).toBe('13');
    expect(stat(readout, 'Items')?.value).toBe('5');
    expect(stat(readout, 'Unweighted mean')?.value).toBe('87.8');
    expect(table(readout)?.rows[0]).toEqual(['Calculus', '88', '4', '30.8%']);
  });

  it('rounds the averages to the chosen places', () => {
    const readout = calculate({ pairs: s.sample, decimals: '2' });
    expect(stat(readout, 'Weighted average')?.value).toBe('86.92');
    expect(stat(readout, 'Unweighted mean')?.value).toBe('87.80');
    const whole = calculate({ pairs: s.sample, decimals: '0' });
    expect(stat(whole, 'Weighted average')?.value).toBe('87');
  });

  it('shows the working', () => {
    const readout = calculate({ pairs: '10 1\n20 3', decimals: 'auto' });
    const working = readout.sections.find(
      (section) => section.kind === 'rows' && section.title === 'Working',
    );
    expect(working?.kind === 'rows' && working.rows.map((entry) => entry.value)).toEqual([
      '70',
      '4',
      '70 ÷ 4 = 17.5',
    ]);
  });

  it('names unnamed items by their line', () => {
    const readout = calculate({ pairs: '\n10 1', decimals: 'auto' });
    expect(table(readout)?.rows[0]?.[0]).toBe('Line 2');
  });

  it('lists at most a hundred items but uses them all', () => {
    const readout = calculate({ pairs: '1 1\n'.repeat(ROWS_SHOWN + 5), decimals: 'auto' });
    expect(table(readout)?.rows).toHaveLength(ROWS_SHOWN);
    expect(stat(readout, 'Items')?.value).toBe('105');
    expect(readout.sections.at(-1)).toEqual({
      kind: 'note',
      tone: 'info',
      text: 'Showing the first 100 of 105 items. The result uses all of them.',
    });
  });

  it('warns when the list reached the length limit', () => {
    const readout = calculate({ pairs: '1 1\n'.repeat(MAX_CHARS / 4), decimals: 'auto' });
    expect(readout.sections[0]).toMatchObject({ kind: 'note', tone: 'warn' });
  });

  it('asks for items when the box is empty', () => {
    expect(() => calculate({ pairs: '', decimals: 'auto' })).toThrow(
      'Enter at least one value and its weight.',
    );
  });
});

import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { allocate, sampleCsv, sampleSize, seededRandom, type SampleOptions } from './logic';
import { fields } from './options';
import { s } from './strings';

const opts = (over: Partial<SampleOptions> = {}): SampleOptions => ({
  ...defaultValues(fields),
  ...over,
});

/** Always takes the first remaining item, so a draw keeps the table's order. */
const first = () => 0;

const lines = (text: string) => text.split('\n');

describe('sampleCsv', () => {
  it('draws N rows and keeps the header', async () => {
    const result = await sampleCsv(s.sample, opts({ count: 3 }), first);
    expect(lines(result.output)).toEqual([
      'id,region,plan,monthly_spend',
      '1,North,Pro,49',
      '2,South,Free,0',
      '3,North,Free,0',
    ]);
    expect(result.summary).toBe('3 rows drawn at random from 12.');
  });

  it('draws a percentage, rounded to whole rows', async () => {
    const result = await sampleCsv(s.sample, opts({ mode: 'percent', percent: 25 }));
    expect(lines(result.output)).toHaveLength(1 + 3);
    expect(sampleSize(opts({ mode: 'percent', percent: 10 }), 15)).toBe(2);
    expect(sampleSize(opts({ mode: 'percent', percent: 0.1 }), 4)).toBe(0);
    expect(sampleSize(opts({ mode: 'percent', percent: 100 }), 7)).toBe(7);
  });

  it('returns every row when more are asked for than exist', async () => {
    const result = await sampleCsv('a\n1\n2', opts({ count: 10 }));
    expect(result.complete).toBe(true);
    expect(result.summary).toBe(s.allRows(10, 2));
    expect(lines(result.output).slice(1).sort()).toEqual(['1', '2']);
  });

  it('draws each row without repeats, and only rows of the table', async () => {
    const csv = ['n', ...Array.from({ length: 50_000 }, (_, i) => String(i))].join('\n');
    const result = await sampleCsv(csv, opts({ count: 2000 }));
    const drawn = lines(result.output).slice(1);
    expect(new Set(drawn).size).toBe(2000);
    expect(drawn.every((cell) => Number(cell) >= 0 && Number(cell) < 50_000)).toBe(true);
    // Kept in table order by default.
    expect(drawn.map(Number)).toEqual([...drawn.map(Number)].sort((a, b) => a - b));
  });

  it('stratifies in proportion to each group', async () => {
    const result = await sampleCsv(s.sample, opts({ count: 6, stratify: 'region' }));
    const regions = lines(result.output)
      .slice(1)
      .map((line) => line.split(',')[1]);
    const count = (name: string) => regions.filter((region) => region === name).length;
    // North 5, South 4, East 3 of 12: shares 2.5, 2 and 1.5 of 6.
    expect([count('North'), count('South'), count('East')]).toEqual([3, 2, 1]);
    expect(result.summary).toBe('6 rows drawn at random from 12. Stratified across 3 groups.');
  });

  it('repeats a seeded draw exactly, and differs for another seed', async () => {
    const csv = ['n', ...Array.from({ length: 1000 }, (_, i) => String(i))].join('\n');
    const a = await sampleCsv(csv, opts({ count: 20, seed: 'audit' }));
    const b = await sampleCsv(csv, opts({ count: 20, seed: 'audit' }));
    const c = await sampleCsv(csv, opts({ count: 20, seed: 'audit 2' }));
    expect(a.output).toBe(b.output);
    expect(a.output).not.toBe(c.output);
  });

  it('can shuffle the order of the sample', async () => {
    const csv = ['n', ...Array.from({ length: 200 }, (_, i) => String(i))].join('\n');
    const result = await sampleCsv(csv, opts({ count: 200, keepOrder: false, seed: 'x' }));
    const drawn = lines(result.output).slice(1).map(Number);
    expect([...drawn].sort((x, y) => x - y)).toEqual(Array.from({ length: 200 }, (_, i) => i));
    expect(drawn).not.toEqual([...drawn].sort((x, y) => x - y));
  });

  it('stratifies a percentage across hostile and Unicode group names', async () => {
    const rows = [
      ...Array.from({ length: 6 }, (_, i) => `${i},__proto__`),
      ...Array.from({ length: 3 }, (_, i) => `${i + 6},Zürich`),
      `9, Zürich `,
    ];
    const { output, summary } = await sampleCsv(
      `id,g\n${rows.join('\n')}`,
      opts({ mode: 'percent', percent: 50, stratify: 'g', seed: 's' }),
    );
    const drawn = lines(output).slice(1);
    expect(drawn).toHaveLength(5);
    expect(drawn.filter((row) => row.endsWith('__proto__'))).toHaveLength(3);
    expect(summary).toContain(s.strata(2));
    expect((await sampleCsv('id\n1', opts({ mode: 'percent', percent: 0.1 }))).output).toBe('id');
  });

  it('keeps Unicode and quoting, and works without a header', async () => {
    const result = await sampleCsv('"a; b";😀\n日本;é', opts({ count: 2, header: false }), first);
    expect(result.output).toBe('"a; b";😀\n日本;é');
  });

  it('refuses a table with no data rows and an unknown column', async () => {
    await expect(sampleCsv('a,b', opts())).rejects.toThrow(s.noRows);
    await expect(sampleCsv('a\n1', opts({ stratify: 'zz' }))).rejects.toThrow(
      'There is no column called “zz”.',
    );
  });
});

describe('allocate', () => {
  it('always sums to the total and never exceeds a group', () => {
    for (const [sizes, total] of [
      [[5, 4, 3], 6],
      [[1, 1, 1], 2],
      [[100, 1], 3],
      [[7], 7],
      [[3, 0, 2], 5],
    ] as [number[], number][]) {
      const quotas = allocate(sizes, total);
      expect(quotas.reduce((a, b) => a + b, 0)).toBe(total);
      quotas.forEach((quota, index) => expect(quota).toBeLessThanOrEqual(sizes[index] ?? 0));
    }
    expect(allocate([1, 1, 1], 2)).toEqual([1, 1, 0]);
    expect(allocate([], 0)).toEqual([]);
  });
});

describe('seededRandom', () => {
  it('stays in range and covers it evenly', () => {
    const random = seededRandom('spread');
    const counts = new Array<number>(6).fill(0);
    for (let i = 0; i < 60_000; i += 1) {
      const value = random(6);
      counts[value] = (counts[value] ?? 0) + 1;
    }
    for (const count of counts) expect(Math.abs(count - 10_000)).toBeLessThan(500);
    expect(() => random(0)).toThrow(RangeError);
  });
});

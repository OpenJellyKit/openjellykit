import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { PHI, goldenReadout, goldenSplit } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = { ...defaultValues(fields) };

describe('PHI', () => {
  it('is the golden ratio', () => {
    expect(PHI).toBeCloseTo(1.6180339887, 10);
    expect(PHI * PHI).toBeCloseTo(PHI + 1, 12);
  });
});

describe('goldenSplit', () => {
  it('splits 100 into 61.803 and 38.197', () => {
    const split = goldenSplit(100);
    expect(split.larger).toBeCloseTo(61.8034, 4);
    expect(split.smaller).toBeCloseTo(38.1966, 4);
    expect(split.timesPhi).toBeCloseTo(161.8034, 4);
  });

  it('keeps the defining proportion for any length', () => {
    for (const length of [0.01, 1, 960, 1440, 99999]) {
      const { larger, smaller } = goldenSplit(length);
      expect(larger + smaller).toBeCloseTo(length, 9);
      expect(length / larger).toBeCloseTo(larger / smaller, 9);
    }
  });

  it('refuses zero, negative and missing lengths', () => {
    expect(() => goldenSplit(0)).toThrow('The length must be greater than zero.');
    expect(() => goldenSplit(-5)).toThrow('The length must be greater than zero.');
    expect(() => goldenSplit(Number.NaN)).toThrow('Every value must be a number.');
  });
});

describe('goldenReadout', () => {
  it('summarises the split of the default length', () => {
    expect(goldenReadout(base).summary?.text).toBe('960px splits into 593.31px and 366.69px.');
  });

  it('builds the scale and its CSS', () => {
    const readout = goldenReadout({ ...base, below: 1, above: 2 });
    expect(readout.sections[2]).toMatchObject({
      kind: 'table',
      rows: [
        ['-1', '9.89', '0.618'],
        ['0', '16', '1'],
        ['1', '25.89', '1.618'],
        ['2', '41.89', '2.618'],
      ],
    });
    expect(readout.sections[3]).toMatchObject({
      kind: 'code',
      text: ':root {\n  --phi-n1: 0.618rem;\n  --phi-0: 1rem;\n  --phi-1: 1.618rem;\n  --phi-2: 2.618rem;\n}',
    });
  });

  it('shows the parts as shares of the length', () => {
    expect(goldenReadout(base).sections[0]).toMatchObject({
      stats: [{ hint: '61.803% of the length' }, { hint: '38.197% of the length' }],
    });
  });

  it('reports a bad scale or root in words', () => {
    expect(() => goldenReadout({ ...base, base: 0 })).toThrow(
      'The base size must be greater than zero.',
    );
    expect(() => goldenReadout({ ...base, root: 0 })).toThrow(
      'The root font size must be greater than zero.',
    );
  });
});

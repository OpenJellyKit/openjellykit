import { describe, expect, it } from 'vitest';
import { cssCustomProperties, designTokens } from '@/engines/css-length';
import { defaultValues } from '@/lib/fields';
import { buildSpacingScale, progressiveMultipliers, spacingSizes } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = { ...defaultValues(fields) };

describe('progressiveMultipliers', () => {
  it('doubles in pairs after 2', () => {
    expect(progressiveMultipliers(12)).toEqual([1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64]);
    expect(progressiveMultipliers(1)).toEqual([1]);
    expect(progressiveMultipliers(3)).toEqual([1, 2, 3]);
    expect(progressiveMultipliers(24)).toHaveLength(24);
  });
});

describe('spacingSizes', () => {
  it('builds the default 4px doubling scale', () => {
    expect(spacingSizes(base)).toEqual([4, 8, 12, 16, 24, 32, 48, 64, 96, 128]);
  });

  it('builds multiples', () => {
    expect(spacingSizes({ ...base, method: 'linear', base: 8, count: 5 })).toEqual([
      8, 16, 24, 32, 40,
    ]);
  });

  it('builds a rounded ratio scale', () => {
    // 4 × 1.5^n: 4, 6, 9, 13.5, 20.25, 30.375 → rounded
    expect(spacingSizes({ ...base, method: 'geometric', count: 6 })).toEqual([4, 6, 9, 14, 20, 30]);
    expect(spacingSizes({ ...base, method: 'geometric', count: 4, roundPx: false })).toEqual([
      4, 6, 9, 13.5,
    ]);
  });

  it('drops steps that round to the same pixel', () => {
    const sizes = spacingSizes({ ...base, method: 'geometric', ratio: 1.05, count: 6 });
    expect(sizes).toEqual([4, 5]);
    expect(new Set(sizes).size).toBe(sizes.length);
  });

  it('can start at zero', () => {
    expect(spacingSizes({ ...base, includeZero: true, count: 3 })).toEqual([0, 4, 8, 12]);
  });

  it('refuses a zero base or a step count out of range', () => {
    expect(() => spacingSizes({ ...base, base: 0 })).toThrow(
      'The base unit must be greater than zero.',
    );
    expect(() => spacingSizes({ ...base, count: 0 })).toThrow('Choose between 1 and 24 steps.');
    expect(() => spacingSizes({ ...base, count: 1000 })).toThrow('Choose between 1 and 24 steps.');
    expect(() => spacingSizes({ ...base, method: 'geometric', ratio: 1 })).toThrow(
      'The ratio must be greater than 1.',
    );
  });
});

describe('buildSpacingScale', () => {
  it('names steps by position and writes rem', () => {
    const steps = buildSpacingScale({ ...base, count: 3 });
    expect(steps).toEqual([
      { name: 'space-1', px: 4, value: '0.25rem' },
      { name: 'space-2', px: 8, value: '0.5rem' },
      { name: 'space-3', px: 12, value: '0.75rem' },
    ]);
  });

  it('names steps by pixel value, with zero and fractions', () => {
    const steps = buildSpacingScale({
      ...base,
      naming: 'pixels',
      unit: 'px',
      includeZero: true,
      base: 1.5,
      count: 2,
    });
    expect(steps.map((step) => [step.name, step.value])).toEqual([
      ['space-0', '0'],
      ['space-1_5', '1.5px'],
      ['space-3', '3px'],
    ]);
  });

  it('numbers from zero when a zero step is included', () => {
    expect(buildSpacingScale({ ...base, includeZero: true, count: 1 }).map((s) => s.name)).toEqual([
      'space-0',
      'space-1',
    ]);
  });

  it('uses the prefix and refuses an unsafe one', () => {
    expect(buildSpacingScale({ ...base, prefix: 'gap', count: 1 })[0]!.name).toBe('gap-1');
    expect(() => buildSpacingScale({ ...base, prefix: 'Gap Size' })).toThrow(
      'The variable name may contain only lowercase letters',
    );
  });

  it('feeds the shared writers', () => {
    const steps = buildSpacingScale({ ...base, count: 2 });
    expect(cssCustomProperties(steps)).toBe(
      ':root {\n  --space-1: 0.25rem;\n  --space-2: 0.5rem;\n}',
    );
    expect(JSON.parse(designTokens(steps))['space-2']).toEqual({
      $value: '0.5rem',
      $type: 'dimension',
    });
  });
});

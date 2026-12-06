import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { cssCustomProperties, designTokens, scssVariables } from '@/engines/css-length';
import { RATIOS, buildTypeScale, ratioOf } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = { ...defaultValues(fields) };

describe('ratios', () => {
  it('match the musical intervals and φ', () => {
    expect(RATIOS['minor-second']).toBeCloseTo(1.0667, 4);
    expect(RATIOS['perfect-fourth']).toBeCloseTo(1.3333, 4);
    expect(RATIOS['augmented-fourth']).toBeCloseTo(1.4142, 4);
    expect(RATIOS.golden).toBeCloseTo(1.618, 3);
    expect(ratioOf({ ratio: 'custom', customRatio: 1.7 })).toBe(1.7);
    expect(ratioOf({ ratio: 'major-third', customRatio: 1.7 })).toBe(1.25);
  });
});

describe('buildTypeScale', () => {
  it('builds a 16px major third scale, largest first', () => {
    const steps = buildTypeScale({ ...base, above: 3, below: 2 });
    expect(steps.map((step) => step.name)).toEqual([
      'step-3',
      'step-2',
      'step-1',
      'step-0',
      'step-n1',
      'step-n2',
    ]);
    // 16 × 1.25^n: 31.25, 25, 20, 16, 12.8, 10.24
    expect(steps.map((step) => step.value)).toEqual([
      '1.9531rem',
      '1.5625rem',
      '1.25rem',
      '1rem',
      '0.8rem',
      '0.64rem',
    ]);
  });

  it('writes pixels when asked, ignoring the root', () => {
    const steps = buildTypeScale({ ...base, unit: 'px', root: 0, above: 1, below: 1 });
    expect(steps.map((step) => step.value)).toEqual(['20px', '16px', '12.8px']);
  });

  it('uses a different root for rem', () => {
    const steps = buildTypeScale({ ...base, root: 20, above: 0, below: 0 });
    expect(steps[0]!.value).toBe('0.8rem');
  });

  it('uses a custom ratio', () => {
    const steps = buildTypeScale({ ...base, ratio: 'custom', customRatio: 2, above: 2, below: 0 });
    expect(steps.map((step) => step.px)).toEqual([64, 32, 16]);
  });

  it('handles the largest scale the form allows', () => {
    const steps = buildTypeScale({ ...base, ratio: 'golden', above: 12, below: 6, base: 1000 });
    expect(steps).toHaveLength(19);
    expect(steps[0]!.px).toBeCloseTo(1000 * RATIOS.golden ** 12, 6);
  });

  it('trims the prefix and refuses names CSS cannot use', () => {
    expect(buildTypeScale({ ...base, prefix: '  font-size ', above: 0, below: 0 })[0]!.name).toBe(
      'font-size-0',
    );
    for (const prefix of ['', '1step', 'Step', 'step size', 'ステップ', '__proto__', 'a;b'])
      expect(() => buildTypeScale({ ...base, prefix })).toThrow(
        'The variable name may contain only lowercase letters',
      );
  });

  it('reports a bad custom ratio in words', () => {
    expect(() => buildTypeScale({ ...base, ratio: 'custom', customRatio: 1 })).toThrow(
      'The ratio must be greater than 1.',
    );
  });
});

describe('output formats', () => {
  const steps = buildTypeScale({ ...base, above: 1, below: 1 });

  it('writes CSS custom properties', () => {
    expect(cssCustomProperties(steps)).toBe(
      ':root {\n  --step-1: 1.25rem;\n  --step-0: 1rem;\n  --step-n1: 0.8rem;\n}',
    );
  });

  it('writes SCSS variables', () => {
    expect(scssVariables(steps)).toBe('$step-1: 1.25rem;\n$step-0: 1rem;\n$step-n1: 0.8rem;');
  });

  it('writes JSON tokens that parse back', () => {
    const parsed = JSON.parse(designTokens(steps)) as Record<string, { $value: string }>;
    expect(Object.keys(parsed)).toEqual(['step-1', 'step-0', 'step-n1']);
    expect(parsed['step-0']).toEqual({ $value: '1rem', $type: 'dimension' });
  });
});

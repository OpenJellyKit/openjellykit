import { describe, expect, it } from 'vitest';
import {
  MAX_LENGTH,
  MAX_STEPS,
  cssCustomProperties,
  designTokens,
  scssVariables,
  stepName,
  tokenPrefix,
  fluidClamp,
  fluidSizeAt,
  formatLength,
  formatNumber,
  modularScale,
  pxToRem,
  remToPx,
  requireNumber,
  roundTo,
} from './index';

describe('named sizes', () => {
  const entries = [
    { name: 'space-1', value: '0.25rem' },
    { name: 'space-n1', value: '2px' },
  ];

  it('writes CSS custom properties, SCSS variables and tokens', () => {
    expect(cssCustomProperties(entries)).toBe(
      ':root {\n  --space-1: 0.25rem;\n  --space-n1: 2px;\n}',
    );
    expect(scssVariables(entries)).toBe('$space-1: 0.25rem;\n$space-n1: 2px;');
    expect(JSON.parse(designTokens(entries))).toEqual({
      'space-1': { $value: '0.25rem', $type: 'dimension' },
      'space-n1': { $value: '2px', $type: 'dimension' },
    });
    expect(cssCustomProperties([])).toBe(':root {\n}');
    expect(designTokens([])).toBe('{}');
  });

  it('names steps, with n below zero', () => {
    expect(stepName('step', 2)).toBe('step-2');
    expect(stepName('step', 0)).toBe('step-0');
    expect(stepName('step', -3)).toBe('step-n3');
  });

  it('accepts only safe prefixes, trimmed', () => {
    expect(tokenPrefix('  font-size ')).toBe('font-size');
    expect(tokenPrefix('s2')).toBe('s2');
    for (const prefix of ['', ' ', '1step', 'Step', 'a b', 'ステップ', '__proto__', 'a;b', 'é'])
      expect(() => tokenPrefix(prefix)).toThrow(
        'The variable name may contain only lowercase letters',
      );
  });
});

describe('roundTo and formatNumber', () => {
  it('rounds without float noise or negative zero', () => {
    expect(roundTo(0.1 + 0.2, 4)).toBe(0.3);
    expect(roundTo(1.00005, 4)).toBe(1.0001);
    expect(roundTo(-0.00001, 4)).toBe(0);
    expect(Object.is(roundTo(-0.00001, 4), -0)).toBe(false);
    expect(roundTo(Number.NaN)).toBe(0);
  });

  it('writes numbers the way CSS does', () => {
    expect(formatNumber(1.5)).toBe('1.5');
    expect(formatNumber(2)).toBe('2');
    expect(formatNumber(0.6944444)).toBe('0.6944');
    expect(formatLength(0, 'rem')).toBe('0');
    expect(formatLength(24, 'px')).toBe('24px');
    expect(formatLength(-0.5, 'rem')).toBe('-0.5rem');
  });
});

describe('px and rem', () => {
  it('converts against the root size', () => {
    expect(pxToRem(24)).toBe(1.5);
    expect(pxToRem(10, 20)).toBe(0.5);
    expect(remToPx(1.25)).toBe(20);
    expect(remToPx(2, 10)).toBe(20);
  });

  it('round-trips every whole pixel up to 2000', () => {
    for (let px = 0; px <= 2000; px++) expect(roundTo(remToPx(pxToRem(px, 18), 18))).toBe(px);
  });

  it('refuses a zero, negative or missing root', () => {
    expect(() => pxToRem(16, 0)).toThrow('The root font size must be greater than zero.');
    expect(() => pxToRem(16, -4)).toThrow('The root font size must be greater than zero.');
    expect(() => remToPx(1, Number.NaN)).toThrow('The root font size must be greater than zero.');
    expect(() => remToPx(1, MAX_LENGTH * 2)).toThrow('Values above 1,000,000 are not supported.');
  });

  it('checks numbers', () => {
    expect(requireNumber(3)).toBe(3);
    expect(() => requireNumber(Number.NaN)).toThrow('Every value must be a number.');
    expect(() => requireNumber(Infinity)).toThrow('Every value must be a number.');
    expect(() => requireNumber(-MAX_LENGTH - 1)).toThrow('not supported');
  });
});

describe('modularScale', () => {
  it('matches a hand-computed major third scale', () => {
    const steps = modularScale({ base: 16, ratio: 1.25, below: 2, above: 3 });
    expect(steps.map((step) => step.step)).toEqual([-2, -1, 0, 1, 2, 3]);
    expect(steps.map((step) => roundTo(step.px, 3))).toEqual([10.24, 12.8, 16, 20, 25, 31.25]);
  });

  it('gives the golden ratio sequence', () => {
    const phi = (1 + Math.sqrt(5)) / 2;
    const steps = modularScale({ base: 10, ratio: phi, below: 0, above: 2 });
    expect(roundTo(steps[2]!.px, 4)).toBe(26.1803);
  });

  it('allows a scale of just the base', () => {
    expect(modularScale({ base: 16, ratio: 1.2, below: 0, above: 0 })).toEqual([
      { step: 0, px: 16 },
    ]);
  });

  it('refuses impossible scales', () => {
    expect(() => modularScale({ base: 16, ratio: 1, below: 1, above: 1 })).toThrow(
      'The ratio must be greater than 1.',
    );
    expect(() => modularScale({ base: 0, ratio: 1.5, below: 1, above: 1 })).toThrow(
      'The base size must be greater than zero.',
    );
    expect(() => modularScale({ base: 16, ratio: 1.5, below: -1, above: 1 })).toThrow(
      `at most ${MAX_STEPS} steps`,
    );
    expect(() => modularScale({ base: 16, ratio: 1.5, below: 0, above: 1e9 })).toThrow(
      `at most ${MAX_STEPS} steps`,
    );
    expect(() => modularScale({ base: 16, ratio: Number.NaN, below: 0, above: 1 })).toThrow(
      'The ratio must be greater than 1.',
    );
  });
});

describe('fluidClamp', () => {
  it('matches the hand-worked 16px to 24px between 320px and 1280px', () => {
    // slope = 8 / 960 = 0.008333 → 0.8333vw; intercept = 16 − 0.008333 × 320 = 13.3333px
    const clamp = fluidClamp({ sizeAtMin: 16, sizeAtMax: 24, minViewport: 320, maxViewport: 1280 });
    expect(clamp.css).toBe('clamp(1rem, 0.8333rem + 0.8333vw, 1.5rem)');
    expect(fluidSizeAt(clamp, 320)).toBeCloseTo(16, 10);
    expect(fluidSizeAt(clamp, 800)).toBeCloseTo(20, 10);
    expect(fluidSizeAt(clamp, 1280)).toBeCloseTo(24, 10);
    expect(fluidSizeAt(clamp, 100)).toBe(16);
    expect(fluidSizeAt(clamp, 4000)).toBe(24);
  });

  it('writes pixels and a custom root', () => {
    const px = fluidClamp({
      sizeAtMin: 16,
      sizeAtMax: 24,
      minViewport: 320,
      maxViewport: 1280,
      unit: 'px',
    });
    expect(px.css).toBe('clamp(16px, 13.3333px + 0.8333vw, 24px)');
    const root = fluidClamp({
      sizeAtMin: 20,
      sizeAtMax: 40,
      minViewport: 400,
      maxViewport: 1200,
      root: 20,
    });
    // slope 0.025 → 2.5vw; intercept 20 − 10 = 10px = 0.5rem at a 20px root
    expect(root.css).toBe('clamp(1rem, 0.5rem + 2.5vw, 2rem)');
  });

  it('handles a size that shrinks as the viewport grows', () => {
    const clamp = fluidClamp({ sizeAtMin: 32, sizeAtMax: 16, minViewport: 400, maxViewport: 1200 });
    // slope −0.02 → −2vw; intercept 32 + 8 = 40px = 2.5rem
    expect(clamp.css).toBe('clamp(1rem, 2.5rem - 2vw, 2rem)');
    expect(fluidSizeAt(clamp, 400)).toBeCloseTo(32, 10);
    expect(fluidSizeAt(clamp, 1200)).toBeCloseTo(16, 10);
  });

  it('writes a negative intercept as a subtraction', () => {
    const clamp = fluidClamp({ sizeAtMin: 10, sizeAtMax: 50, minViewport: 400, maxViewport: 800 });
    // slope 0.1 → 10vw; intercept 10 − 40 = −30px
    expect(clamp.css).toBe('clamp(0.625rem, 10vw - 1.875rem, 3.125rem)');
    expect(fluidSizeAt(clamp, 600)).toBeCloseTo(30, 10);
  });

  it('drops a zero intercept', () => {
    const clamp = fluidClamp({ sizeAtMin: 4, sizeAtMax: 12, minViewport: 400, maxViewport: 1200 });
    expect(clamp.css).toBe('clamp(0.25rem, 1vw, 0.75rem)');
  });

  it('collapses equal sizes to a plain length', () => {
    const clamp = fluidClamp({ sizeAtMin: 18, sizeAtMax: 18, minViewport: 320, maxViewport: 1280 });
    expect(clamp.constant).toBe(true);
    expect(clamp.css).toBe('1.125rem');
    expect(fluidSizeAt(clamp, 999)).toBe(18);
  });

  it('allows a zero size', () => {
    expect(
      fluidClamp({ sizeAtMin: 0, sizeAtMax: 16, minViewport: 400, maxViewport: 1200 }).css,
    ).toBe('clamp(0, 2vw - 0.5rem, 1rem)');
  });

  it('refuses impossible input', () => {
    const base = { sizeAtMin: 16, sizeAtMax: 24, minViewport: 320, maxViewport: 1280 };
    expect(() => fluidClamp({ ...base, maxViewport: 320 })).toThrow(
      'The maximum viewport width must be larger than the minimum.',
    );
    expect(() => fluidClamp({ ...base, sizeAtMin: -1 })).toThrow('Sizes cannot be negative.');
    expect(() => fluidClamp({ ...base, minViewport: 0 })).toThrow(
      'Viewport widths must be greater than zero.',
    );
    expect(() => fluidClamp({ ...base, sizeAtMax: Number.NaN })).toThrow(
      'Every value must be a number.',
    );
    expect(() => fluidClamp({ ...base, root: 0 })).toThrow(
      'The root font size must be greater than zero.',
    );
  });
});

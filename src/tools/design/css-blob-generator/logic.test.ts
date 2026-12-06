import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  blobRadii,
  buildCss,
  morphFrames,
  previewAnimation,
  radiusText,
  radiusValue,
} from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('blobRadii', () => {
  it('is a circle at zero irregularity', () => {
    expect(radiusText(blobRadii(123, 0))).toBe('50% 50% 50% 50% / 50% 50% 50% 50%');
  });

  it('always closes each side: paired radii sum to 100%', () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const [a, b, c, d, e, f, g, h] = blobRadii(seed, 45);
      expect((a ?? 0) + (b ?? 0)).toBe(100); // top
      expect((c ?? 0) + (d ?? 0)).toBe(100); // bottom
      expect((f ?? 0) + (g ?? 0)).toBe(100); // right
      expect((e ?? 0) + (h ?? 0)).toBe(100); // left
    }
  });

  it('keeps every radius within 50% ± irregularity, and never zero', () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      for (const value of blobRadii(seed, 45)) {
        expect(value).toBeGreaterThanOrEqual(5);
        expect(value).toBeLessThanOrEqual(95);
      }
      for (const value of blobRadii(seed, 10)) {
        expect(Math.abs(value - 50)).toBeLessThanOrEqual(10);
      }
    }
  });

  it('clamps irregularity outside its range', () => {
    expect(blobRadii(9, -20)).toEqual(blobRadii(9, 0));
    expect(blobRadii(9, 500)).toEqual(blobRadii(9, 45));
  });

  it('repeats for a seed and changes between seeds', () => {
    expect(blobRadii(42, 30)).toEqual(blobRadii(42, 30));
    expect(blobRadii(42, 30)).not.toEqual(blobRadii(43, 30));
  });
});

describe('css-blob-generator', () => {
  it('writes eight values with a slash', () => {
    expect(radiusValue(base)).toMatch(/^(\d+% ){4}\/( \d+%){4}$/);
  });

  it('writes a static rule with a gradient by default', () => {
    const css = buildCss(base);
    expect(css).toBe(
      [
        '.blob {',
        '  width: 280px;',
        '  height: 280px;',
        '  background: linear-gradient(135deg, #7c3aed, #0b7c78);',
        `  border-radius: ${radiusValue(base)};`,
        '}',
      ].join('\n'),
    );
    expect(css).not.toContain('@keyframes');
  });

  it('uses a flat color without the gradient', () => {
    expect(buildCss({ ...base, gradient: false })).toContain('  background: #7c3aed;');
  });

  it('adds keyframes, timing and a reduced-motion rule when animated', () => {
    const css = buildCss({ ...base, animate: true, duration: 12 });
    const [first, second, third] = morphFrames(base);
    expect(css).toContain('  animation: blob-morph 12s ease-in-out infinite;');
    expect(css).toContain(`  0%,\n  100% {\n    border-radius: ${first};`);
    expect(css).toContain(`  33% {\n    border-radius: ${second};`);
    expect(css).toContain(`  66% {\n    border-radius: ${third};`);
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(first).toBe(radiusValue(base));
  });

  it('loops the preview back to the first shape', () => {
    const { keyframes, duration } = previewAnimation({ ...base, duration: 5 });
    expect(duration).toBe(5000);
    expect(keyframes[0]?.borderRadius).toBe(keyframes[3]?.borderRadius);
    expect(keyframes.map((frame) => frame.offset)).toEqual([0, 0.33, 0.66, 1]);
  });

  it('treats a missing or wild shape number as a valid one', () => {
    expect(radiusValue({ ...base, seed: Number.NaN })).toBe(radiusValue({ ...base, seed: 1 }));
    expect(radiusValue({ ...base, seed: 1e12 })).toBe(radiusValue({ ...base, seed: 999_999 }));
  });
});

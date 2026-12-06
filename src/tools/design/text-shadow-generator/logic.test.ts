import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { buildCss, shadowValue, textShadowLayers } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('text-shadow-generator', () => {
  it('builds the default custom shadow', () => {
    expect(buildCss(base)).toBe('text-shadow: 2px 3px 6px rgba(15, 23, 42, 0.35);');
  });

  it('adds a second layer only when asked', () => {
    expect(shadowValue({ ...base, second: true })).toBe(
      '2px 3px 6px rgba(15, 23, 42, 0.35), 0 1px 1px rgba(15, 23, 42, 0.4)',
    );
    expect(textShadowLayers({ ...base, second: false })).toHaveLength(1);
    expect(textShadowLayers({ ...base, style: 'hard', second: true })).toHaveLength(1);
  });

  it('makes a crisp, opaque hard offset', () => {
    expect(shadowValue({ ...base, style: 'hard', x: 4, y: -4, opacity: 10 })).toBe(
      '4px -4px 0 #0f172a',
    );
  });

  it('steps a long shadow one pixel at a time along the direction', () => {
    expect(shadowValue({ ...base, style: 'long', depth: 3, angle: 0 })).toBe(
      '1px 0 0 #0f172a, 2px 0 0 #0f172a, 3px 0 0 #0f172a',
    );
    expect(shadowValue({ ...base, style: 'long', depth: 2, angle: 90 })).toBe(
      '0 1px 0 #0f172a, 0 2px 0 #0f172a',
    );
    expect(shadowValue({ ...base, style: 'long', depth: 1, angle: 45 })).toBe(
      '0.71px 0.71px 0 #0f172a',
    );
    expect(shadowValue({ ...base, style: 'long', depth: 1, angle: 180 })).toBe('-1px 0 0 #0f172a');
  });

  it('fades a long shadow so the last step is faintest', () => {
    const layers = textShadowLayers({ ...base, style: 'long', depth: 4, angle: 0, fade: true });
    expect(layers.map((layer) => layer.color)).toEqual([
      '#0f172a',
      'rgba(15, 23, 42, 0.75)',
      'rgba(15, 23, 42, 0.5)',
      'rgba(15, 23, 42, 0.25)',
    ]);
  });

  it('caps the depth and the glow layers at their limits', () => {
    expect(textShadowLayers({ ...base, style: 'long', depth: 10_000 })).toHaveLength(80);
    expect(textShadowLayers({ ...base, style: 'long', depth: 0 })).toHaveLength(1);
    expect(textShadowLayers({ ...base, style: 'glow', strength: 99 })).toHaveLength(5);
  });

  it('doubles the reach of each glow layer', () => {
    expect(shadowValue({ ...base, style: 'glow', blur: 4, strength: 3, opacity: 100 })).toBe(
      '0 0 4px #0f172a, 0 0 8px #0f172a, 0 0 16px #0f172a',
    );
    expect(shadowValue({ ...base, style: 'glow', blur: 0, strength: 1, opacity: 50 })).toBe(
      '0 0 1px rgba(15, 23, 42, 0.5)',
    );
  });

  it('keeps the preview text out of the CSS, whatever it holds', () => {
    expect(buildCss({ ...base, text: '日本語 😀 </style>' })).toBe(buildCss(base));
  });

  it('points a long shadow along each axis with no negative zero', () => {
    const long = { ...base, style: 'long' as const, depth: 1, fade: false };
    expect(shadowValue({ ...long, angle: 90 })).toBe('0 1px 0 #0f172a');
    expect(shadowValue({ ...long, angle: 180 })).toBe('-1px 0 0 #0f172a');
    expect(shadowValue({ ...long, angle: 270 })).toBe('0 -1px 0 #0f172a');
  });

  it('keeps fractional and extreme values from a shared link valid', () => {
    expect(shadowValue({ ...base, style: 'hard', x: -50, y: 50.4 })).toBe('-50px 50.4px 0 #0f172a');
    expect(textShadowLayers({ ...base, style: 'long', depth: 0.2 })).toHaveLength(1);
  });
});

import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { describePattern, drawing, edge, swatchSvg, tileSvg, tilesAcross } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('pattern-generator', () => {
  it('starts with a 4 × 4 swatch of 48 px wave tiles', () => {
    expect(edge(base)).toBe(192);
    const plan = drawing(base);
    expect(plan).toMatchObject({
      tile: 48,
      count: 4,
      foreground: '#0b7c78',
      background: '#f1f5f4',
    });
    expect(plan.shapes).toHaveLength(1);
    const [wave] = plan.shapes;
    expect(wave).toMatchObject({
      type: 'wave',
      d: 'M -48 24 Q -36 0 -24 24 T 0 24 T 24 24 T 48 24 T 72 24 T 96 24',
    });
    expect(wave?.type === 'wave' && wave.width).toBeCloseTo(7.2, 9);
  });

  it('writes a single seamless tile and a repeated swatch of the same pattern', () => {
    const options: Options = { ...base, kind: 'grid', size: 20, weight: 20, repeat: 3 };
    expect(tileSvg(options)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">' +
        '<rect width="20" height="20" fill="#f1f5f4"/>' +
        '<rect x="0" y="0" width="2" height="20" fill="#0b7c78"/>' +
        '<rect x="0" y="0" width="20" height="2" fill="#0b7c78"/></svg>',
    );
    const swatch = swatchSvg(options);
    expect(swatch).toContain('width="60" height="60"');
    expect(swatch).toContain('<pattern id="tile" width="20" height="20"');
  });

  it('leaves the background out when transparent', () => {
    const options: Options = { ...base, transparent: true };
    expect(drawing(options).background).toBeNull();
    expect(tileSvg(options)).not.toContain('fill="#f1f5f4"');
    expect(describePattern(options)).toBe(
      'Waves pattern in #0b7c78 on a transparent background, 4 by 4 tiles',
    );
  });

  it('covers every pattern kind', () => {
    for (const kind of ['dots', 'grid', 'waves', 'stripes', 'checks', 'zigzag'] as const)
      expect(drawing({ ...base, kind }).shapes.length).toBeGreaterThan(0);
    expect(drawing({ ...base, kind: 'dots', stagger: true }).shapes).toHaveLength(5);
    const [stripe] = drawing({ ...base, kind: 'stripes', direction: 'vertical' }).shapes;
    expect(stripe).toMatchObject({ type: 'rect', x: 0, y: 0, height: 48 });
    expect(stripe?.type === 'rect' && stripe.width).toBeCloseTo(14.4, 9);
  });

  it('keeps the export within the 4096-pixel canvas limit', () => {
    expect(edge({ ...base, size: 400, repeat: 8 })).toBe(3200);
    // A size beyond the controls, as from an edited link, still cannot overflow.
    expect(tilesAcross({ ...base, size: 1000, repeat: 8 })).toBe(4);
    expect(edge({ ...base, size: 1000, repeat: 8 })).toBe(4000);
    expect(edge({ ...base, size: 4, repeat: 1 })).toBe(4);
  });

  it('rounds a fractional tile size so tiles meet on whole pixels', () => {
    expect(drawing({ ...base, size: 30.6 }).tile).toBe(31);
  });
});

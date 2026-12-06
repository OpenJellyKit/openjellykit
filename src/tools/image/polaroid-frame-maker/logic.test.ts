import { describe, expect, it } from 'vitest';
import { graphemes } from '@/engines/image-text-layer';
import { BORDER, cropFor, layoutCaption, planInstant } from './logic';

const DESKTOP = 100_000_000;
const IPHONE = 4096 * 4096;
/** Every character is half as wide as the font is tall. */
const measure = (text: string, size: number) => graphemes(text).length * size * 0.5;
const flat = { shape: 'square', tilt: 0, shadow: false } as const;

describe('cropFor', () => {
  it('takes a centred square from a landscape photo', () => {
    expect(cropFor({ width: 4000, height: 3000 }, 'square')).toEqual({
      x: 500,
      y: 0,
      width: 3000,
      height: 3000,
    });
  });
  it('takes a centred square from a portrait photo', () => {
    expect(cropFor({ width: 3, height: 8 }, 'square')).toEqual({ x: 0, y: 2, width: 3, height: 3 });
  });
  it('keeps the whole photo when asked', () => {
    expect(cropFor({ width: 4000, height: 3000 }, 'original')).toEqual({
      x: 0,
      y: 0,
      width: 4000,
      height: 3000,
    });
  });
});

describe('planInstant', () => {
  it('gives a square photo the classic card: narrow sides and top, a wide bottom', () => {
    const plan = planInstant({ width: 1000, height: 1000 }, flat, DESKTOP);
    expect(plan).toMatchObject({ width: 1120, height: 1360, scale: 1 });
    expect(plan.photo).toEqual({ x: 60, y: 60, width: 1000, height: 1000 });
    expect(plan.card).toMatchObject({ width: 1120, height: 1360, centerX: 560, centerY: 680 });
    // About 88 by 107, the proportions of the familiar prints.
    expect(plan.card.width / plan.card.height).toBeCloseTo(88 / 107, 2);
    const bottom = plan.card.height - plan.photo.y - plan.photo.height;
    expect(bottom / plan.photo.x).toBeCloseTo(BORDER.bottom / BORDER.side, 6);
  });

  it('puts the caption box inside the bottom edge', () => {
    const plan = planInstant({ width: 1000, height: 1000 }, flat, DESKTOP);
    expect(plan.caption.x).toBe(60);
    expect(plan.caption.width).toBe(1000);
    expect(plan.caption.y).toBeGreaterThan(1060);
    expect(plan.caption.y + plan.caption.height).toBeLessThan(1360);
  });

  it('keeps a landscape photo’s shape when asked, with borders from its shorter side', () => {
    const plan = planInstant({ width: 400, height: 200 }, { ...flat, shape: 'original' }, DESKTOP);
    expect(plan.photo).toEqual({ x: 12, y: 12, width: 400, height: 200 });
    expect(plan).toMatchObject({ width: 424, height: 272 });
  });

  it('makes room for a tilt and a shadow', () => {
    const plain = planInstant({ width: 1000, height: 1000 }, flat, DESKTOP);
    const tilted = planInstant({ width: 1000, height: 1000 }, { ...flat, tilt: 5 }, DESKTOP);
    const shaded = planInstant({ width: 1000, height: 1000 }, { ...flat, shadow: true }, DESKTOP);
    expect(tilted.width).toBeGreaterThan(plain.width);
    expect(tilted.height).toBeGreaterThan(plain.height);
    expect(tilted.card.tilt).toBe(5);
    expect(shaded.width).toBeGreaterThan(plain.width);
    expect(shaded.shadow).not.toBeNull();
    expect(plain.shadow).toBeNull();
  });

  it('clamps the tilt to ten degrees either way', () => {
    expect(planInstant({ width: 10, height: 10 }, { ...flat, tilt: 45 }, DESKTOP).card.tilt).toBe(
      10,
    );
    expect(planInstant({ width: 10, height: 10 }, { ...flat, tilt: -90 }, DESKTOP).card.tilt).toBe(
      -10,
    );
    expect(
      planInstant({ width: 10, height: 10 }, { ...flat, tilt: Number.NaN }, DESKTOP).card.tilt,
    ).toBe(0);
  });

  it('scales a 48 MP phone photo down to an iPhone canvas, keeping the proportions', () => {
    const plan = planInstant({ width: 8064, height: 6048 }, { ...flat, shadow: true }, IPHONE);
    expect(plan.scale).toBeLessThan(1);
    expect(plan.width * plan.height).toBeLessThanOrEqual(IPHONE);
    expect(plan.crop).toEqual({ x: 1008, y: 0, width: 6048, height: 6048 });
    expect(plan.photo.width).toBeCloseTo(6048 * plan.scale, 6);
    // Without the shadow, the exact scale rounds to 1,322 pixels past what the canvas holds there.
    const bare = planInstant({ width: 8064, height: 6048 }, flat, IPHONE);
    expect(bare.width * bare.height).toBeLessThanOrEqual(IPHONE);
  });

  it('keeps a one-pixel photo drawable', () => {
    const plan = planInstant({ width: 1, height: 1 }, flat, DESKTOP);
    expect(plan.width).toBeGreaterThanOrEqual(1);
    expect(plan.height).toBeGreaterThanOrEqual(1);
  });
});

describe('layoutCaption', () => {
  const box = { x: 60, y: 1100, width: 1000, height: 200 };

  it('draws nothing for an empty or blank caption', () => {
    expect(layoutCaption('', box, measure)).toBeNull();
    expect(layoutCaption('   \n ', box, measure)).toBeNull();
  });

  it('sizes a short caption to the band, not to the width', () => {
    const layout = layoutCaption('Hi', box, measure)!;
    expect(layout.fontSize).toBe(124);
    expect(layout.lines).toEqual(['Hi']);
    expect(layout.fits).toBe(true);
  });

  it('shrinks a long caption to fit the width', () => {
    const layout = layoutCaption('A long afternoon by the lake with everyone', box, measure)!;
    expect(layout.fits).toBe(true);
    expect(layout.width).toBeLessThanOrEqual(box.width);
    expect(layout.height).toBeLessThanOrEqual(box.height);
    expect(layout.fontSize).toBeLessThan(124);
  });

  it('centres the block vertically in its box', () => {
    const layout = layoutCaption('Hi', box, measure)!;
    expect(layout.y).toBeCloseTo(box.y + (box.height - layout.height) / 2, 6);
    expect(layout.x).toBe(60);
  });

  it('counts emoji and accents as single characters', () => {
    const layout = layoutCaption('Été 🌊🏖️', box, measure)!;
    expect(layout.lines.join(' ')).toBe('Été 🌊🏖️');
  });

  it('reports a caption that cannot fit even at the smallest size', () => {
    const layout = layoutCaption('x'.repeat(80), { x: 0, y: 0, width: 20, height: 20 }, measure)!;
    expect(layout.fits).toBe(false);
  });
});

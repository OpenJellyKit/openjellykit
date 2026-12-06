import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  autoSlideCount,
  GUIDE_MAX_SIDE,
  guideLayout,
  guideName,
  MAX_SLIDES,
  planSlides,
  SLIDE_SIZES,
  tileName,
  tilesFor,
  tileType,
  type SlideOptions,
} from './logic';
import { fields } from './options';

const all = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const;
const safari = ['image/jpeg', 'image/png'] as const;

describe('tilesFor', () => {
  it('cuts a 3-slide carousel from a 3240 × 1350 panorama', () => {
    const tiles = tilesFor({ width: 3240, height: 1350 }, { rows: 1, columns: 3 });
    expect(tiles).toEqual([
      { x: 0, y: 0, width: 1080, height: 1350 },
      { x: 1080, y: 0, width: 1080, height: 1350 },
      { x: 2160, y: 0, width: 1080, height: 1350 },
    ]);
  });

  it('numbers a 3 × 3 grid row by row', () => {
    const tiles = tilesFor({ width: 900, height: 900 }, { rows: 3, columns: 3 });
    expect(tiles[1]).toEqual({ x: 300, y: 0, width: 300, height: 300 });
    expect(tiles[3]).toEqual({ x: 0, y: 300, width: 300, height: 300 });
  });

  it('refuses a split finer than the pixels', () => {
    expect(() => tilesFor({ width: 10, height: 2 }, { rows: 3, columns: 2 })).toThrow(
      'cannot be cut into 2 columns and 3 rows',
    );
  });
});

describe('tileType', () => {
  it('uses the chosen format', () => {
    expect(tileType('png', 'jpeg', all)).toBe('image/png');
    expect(tileType('jpeg', 'png', safari)).toBe('image/jpeg');
  });

  it('keeps the image format when the browser writes it, else PNG', () => {
    expect(tileType('original', 'jpeg', all)).toBe('image/jpeg');
    expect(tileType('original', 'webp', all)).toBe('image/webp');
    expect(tileType('original', 'webp', safari)).toBe('image/png');
    expect(tileType('original', 'gif', all)).toBe('image/png');
    expect(tileType('original', 'heic', all)).toBe('image/png');
    expect(tileType('original', null, all)).toBe('image/png');
  });
});

describe('tileName', () => {
  it('pads numbers so files sort in order', () => {
    expect(tileName('beach.JPG', 0, 3, 'image/jpeg')).toBe('beach-01.jpg');
    expect(tileName('beach.JPG', 11, 12, 'image/png')).toBe('beach-12.png');
    expect(tileName('map.png', 4, 400, 'image/png')).toBe('map-005.png');
  });

  it('keeps Unicode names and names a nameless file', () => {
    expect(tileName('夏 🌊.webp', 1, 3, 'image/webp')).toBe('夏 🌊-02.webp');
    expect(tileName('  ', 0, 1, 'image/png')).toBe('image-01.png');
  });
});

const slideOptions = (extra: Partial<SlideOptions> = {}): SlideOptions => ({
  slideSize: 'portrait',
  count: 'auto',
  slides: 3,
  fit: 'crop',
  ...extra,
});

describe('existing options and links', () => {
  it('keeps rows, columns and format with their defaults, and opens in the grid', () => {
    const defaults = defaultValues(fields);
    expect(defaults).toMatchObject({ mode: 'grid', rows: 1, columns: 3, format: 'original' });
    expect(fields.rows).toMatchObject({ min: 1, max: 20, step: 1 });
    expect(fields.columns).toMatchObject({ min: 1, max: 20, step: 1 });
    expect(fields.format.options.map((o) => o.value)).toEqual(['original', 'png', 'jpeg']);
    expect(tilesFor({ width: 300, height: 100 }, defaults)).toHaveLength(3);
  });
});

describe('autoSlideCount', () => {
  it('picks the count that crops least', () => {
    expect(autoSlideCount({ width: 3240, height: 1350 }, SLIDE_SIZES.portrait)).toBe(3);
    expect(autoSlideCount({ width: 3240, height: 1080 }, SLIDE_SIZES.square)).toBe(3);
    expect(autoSlideCount({ width: 6000, height: 2000 }, SLIDE_SIZES.portrait)).toBe(4); // 3.75
    expect(autoSlideCount({ width: 6000, height: 2000 }, SLIDE_SIZES.square)).toBe(3);
  });
  it('is at least one and at most twenty', () => {
    expect(autoSlideCount({ width: 1000, height: 4000 }, SLIDE_SIZES.portrait)).toBe(1);
    expect(autoSlideCount({ width: 100_000, height: 100 }, SLIDE_SIZES.square)).toBe(MAX_SLIDES);
  });
});

describe('planSlides', () => {
  it('lays an exact 3240 × 1350 panorama on three 4:5 slides with nothing cropped', () => {
    const plan = planSlides({ width: 3240, height: 1350 }, slideOptions());
    expect(plan.count).toBe(3);
    expect(plan.slide).toEqual({ width: 1080, height: 1350 });
    expect(plan.draw).toEqual({ x: 0, y: 0, width: 3240, height: 1350 });
    expect(plan.seams).toEqual([1080, 2160]);
    expect(plan.kept).toEqual({ x: 0, y: 0, width: 3240, height: 1350 });
  });

  it('crops a too-wide picture evenly from both sides', () => {
    // 4000 × 1000 on three 1080 × 1080 squares: scale 1.08, 4320 wide, 240 px cut off in all.
    const plan = planSlides(
      { width: 4000, height: 1000 },
      slideOptions({ slideSize: 'square', count: 'set', slides: 3 }),
    );
    expect(plan.draw.width).toBeCloseTo(4320, 9);
    expect(plan.draw.height).toBeCloseTo(1080, 9);
    expect(plan.draw.x).toBeCloseTo(-540, 9);
    expect(plan.draw.y).toBeCloseTo(0, 9);
    expect(plan.kept.x).toBeCloseTo(500, 9);
    expect(plan.kept.width).toBeCloseTo(3000, 9);
    expect(plan.seams[0]).toBeCloseTo(1500, 9);
    expect(plan.seams[1]).toBeCloseTo(2500, 9);
  });

  it('crops a too-tall picture from top and bottom', () => {
    const plan = planSlides(
      { width: 2000, height: 2000 },
      slideOptions({ count: 'set', slides: 2 }),
    );
    // A 2160 wide strip: scale 1.08, the picture is 2160 tall on 1350 tall slides.
    expect(plan.draw.y).toBeCloseTo(-405, 9);
    expect(plan.kept.y).toBeCloseTo(375, 9);
    expect(plan.kept.height).toBeCloseTo(1250, 9);
    expect(plan.seams).toHaveLength(1);
    expect(plan.seams[0]).toBeCloseTo(1000, 9);
  });

  it('fits the whole picture on a border when asked', () => {
    const plan = planSlides(
      { width: 4000, height: 1000 },
      slideOptions({ slideSize: 'square', count: 'set', slides: 3, fit: 'pad' }),
    );
    // Limited by width: 3240 / 4000 = 0.81, so 810 tall, centred with 135 px above and below.
    const near = (rect: Record<string, number>) =>
      Object.fromEntries(Object.entries(rect).map(([k, v]) => [k, Math.round(v * 1e6) / 1e6]));
    expect(near(plan.draw)).toEqual({ x: 0, y: 135, width: 3240, height: 810 });
    expect(near(plan.kept)).toEqual({ x: 0, y: 0, width: 4000, height: 1000 });
    expect(plan.seams[0]).toBeCloseTo(1333.3333, 3);
  });

  it('puts every cut exactly one slide width further along the same drawing', () => {
    const plan = planSlides({ width: 5123, height: 1777 }, slideOptions());
    const scale = plan.draw.width / 5123;
    expect(plan.draw.width).toBeGreaterThanOrEqual(plan.count * 1080 - 1e-6);
    expect(plan.draw.height).toBeGreaterThanOrEqual(1350 - 1e-6);
    for (const [k, seam] of plan.seams.entries()) {
      expect(plan.draw.x + seam * scale).toBeCloseTo((k + 1) * 1080, 6);
    }
  });

  it('clamps a chosen count and handles a one-pixel picture', () => {
    const square = { width: 10, height: 10 };
    expect(planSlides(square, slideOptions({ count: 'set', slides: 99 })).count).toBe(20);
    expect(planSlides(square, slideOptions({ count: 'set', slides: 0 })).count).toBe(1);
    expect(planSlides(square, slideOptions({ count: 'set', slides: Number.NaN })).count).toBe(1);
    const tiny = planSlides({ width: 1, height: 1 }, slideOptions());
    expect(tiny.count).toBe(1);
    expect(tiny.draw.width).toBe(1350);
    expect(tiny.seams).toEqual([]);
  });

  it('fits a tall picture whole on one slide, and crops an extreme panorama to twenty', () => {
    const tall = planSlides({ width: 1000, height: 4000 }, slideOptions({ fit: 'pad' }));
    expect(tall.count).toBe(1);
    expect(tall.draw.height).toBeCloseTo(1350, 9);
    expect(tall.draw.width).toBeCloseTo(337.5, 9);
    expect(tall.draw.x).toBeCloseTo(371.25, 9);
    expect(tall.kept.x).toBe(0);
    expect(tall.kept.y).toBe(0);
    expect(tall.kept.width).toBeCloseTo(1000, 9);
    expect(tall.kept.height).toBeCloseTo(4000, 9);
    const strip = planSlides({ width: 1_000_000, height: 1000 }, slideOptions());
    expect(strip.count).toBe(MAX_SLIDES);
    expect(strip.draw.height).toBeCloseTo(1350, 6);
    expect(strip.kept.width).toBeCloseTo((20 * 1080) / 1.35, 6);
    expect(strip.kept.x + strip.kept.width / 2).toBeCloseTo(500_000, 6);
  });

  it('refuses a picture with no pixels', () => {
    expect(() => planSlides({ width: 0, height: 100 }, slideOptions())).toThrow(
      'This image has no pixels to split.',
    );
    expect(() => planSlides({ width: Number.NaN, height: 100 }, slideOptions())).toThrow(
      'no pixels',
    );
  });
});

describe('guideLayout', () => {
  it('shows a cropped picture whole, scaled to the longest side, with the strip inside it', () => {
    const plan = planSlides(
      { width: 4000, height: 1000 },
      slideOptions({ slideSize: 'square', count: 'set', slides: 3 }),
    );
    const layout = guideLayout(plan, 1600);
    // The picture spans 4320 × 1080 slide pixels; the guide shows it at 1600 / 4320.
    expect(layout.width).toBe(1600);
    expect(layout.height).toBe(400);
    expect(layout.picture.x).toBeCloseTo(0, 9);
    expect(layout.strip.x).toBeCloseTo(540 * (1600 / 4320), 9);
    expect(layout.strip.width).toBeCloseTo(1200, 9);
    expect(layout.seams).toHaveLength(2);
    expect(layout.seams[0]).toBeCloseTo(layout.strip.x + 400, 9);
  });

  it('frames a fitted picture with its border and never enlarges', () => {
    const plan = planSlides(
      { width: 1080, height: 100 },
      slideOptions({ slideSize: 'square', count: 'set', slides: 1, fit: 'pad' }),
    );
    const layout = guideLayout(plan, 1600);
    expect(layout).toMatchObject({ width: 1080, height: 1080 });
    expect(layout.strip).toEqual({ x: 0, y: 0, width: 1080, height: 1080 });
    expect(layout.picture.y).toBeCloseTo(490, 9);
    expect(layout.seams).toEqual([]);
  });

  it('stays small for twenty slides', () => {
    const plan = planSlides({ width: 100_000, height: 1000 }, slideOptions());
    const layout = guideLayout(plan);
    expect(Math.max(layout.width, layout.height)).toBeLessThanOrEqual(GUIDE_MAX_SIDE);
    expect(layout.seams).toHaveLength(19);
  });
});

describe('guideName', () => {
  it('sorts after the numbered slides and keeps Unicode', () => {
    expect(guideName('beach.JPG')).toBe('beach-seams.jpg');
    expect(guideName('夏 🌊.png')).toBe('夏 🌊-seams.jpg');
    expect(guideName(' ')).toBe('image-seams.jpg');
    expect([guideName('a.png'), tileName('a.png', 0, 3, 'image/png')].sort()[1]).toBe(
      'a-seams.jpg',
    );
  });
});

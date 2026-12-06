import { applyMatrix, type Size } from '@/engines/image-canvas';
import { defaultValues, isVisible } from '@/lib/fields';
import { describe, expect, it } from 'vitest';
import {
  fillFor,
  largestWithRatio,
  outputName,
  outputType,
  parseRatio,
  planTransform,
  smallestWithRatio,
  qualityFor,
} from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);
const opts = (over: Partial<Options>): Options => ({ ...base, ...over });

/** Where the source pixel centre (x + 0.5, y + 0.5) lands, as a whole output pixel. */
function lands(plan: ReturnType<typeof planTransform>, x: number, y: number): [number, number] {
  const [ox, oy] = applyMatrix(plan.matrix, x + 0.5, y + 0.5);
  return [Math.floor(ox), Math.floor(oy)];
}

describe('parseRatio', () => {
  it('reads width:height and refuses anything else', () => {
    expect(parseRatio('16:9')).toEqual([16, 9]);
    expect(parseRatio('1:1')).toEqual([1, 1]);
    expect(parseRatio('original')).toBeNull();
    expect(parseRatio('0:1')).toBeNull();
    expect(parseRatio('')).toBeNull();
  });
});

describe('largestWithRatio', () => {
  it('cuts the sides of a wide picture and the top and bottom of a tall one', () => {
    expect(largestWithRatio({ width: 400, height: 300 }, [1, 1])).toEqual({
      width: 300,
      height: 300,
    });
    expect(largestWithRatio({ width: 300, height: 400 }, [1, 1])).toEqual({
      width: 300,
      height: 300,
    });
    expect(largestWithRatio({ width: 1920, height: 1080 }, [4, 3])).toEqual({
      width: 1440,
      height: 1080,
    });
    expect(largestWithRatio({ width: 1000, height: 1000 }, [16, 9])).toEqual({
      width: 1000,
      height: 563,
    });
  });

  it('keeps a picture that already has the ratio, and the original when there is none', () => {
    expect(largestWithRatio({ width: 1600, height: 900 }, [16, 9])).toEqual({
      width: 1600,
      height: 900,
    });
    expect(largestWithRatio({ width: 7, height: 3 }, null)).toEqual({ width: 7, height: 3 });
  });

  it('never returns less than one pixel or more than the picture', () => {
    expect(largestWithRatio({ width: 1, height: 1000 }, [16, 9])).toEqual({ width: 1, height: 1 });
    expect(largestWithRatio({ width: 1000, height: 1 }, [9, 16])).toEqual({ width: 1, height: 1 });
    expect(largestWithRatio({ width: 3, height: 2 }, [2, 1])).toEqual({ width: 3, height: 2 });
  });
});

describe('planTransform', () => {
  it('leaves a picture unchanged with the defaults', () => {
    const plan = planTransform({ width: 40, height: 30 }, base);
    expect(plan).toMatchObject({ width: 40, height: 30, padding: 0 });
    expect(lands(plan, 0, 0)).toEqual([0, 0]);
    expect(lands(plan, 39, 29)).toEqual([39, 29]);
  });

  it('rotates a quarter turn right: the top-left corner goes top-right', () => {
    const plan = planTransform({ width: 40, height: 30 }, opts({ rotate: '90' }));
    expect(plan).toMatchObject({ width: 30, height: 40 });
    expect(lands(plan, 0, 0)).toEqual([29, 0]);
    expect(lands(plan, 39, 0)).toEqual([29, 39]);
  });

  it('rotates a quarter turn left and a half turn', () => {
    const left = planTransform({ width: 40, height: 30 }, opts({ rotate: '270' }));
    expect(lands(left, 0, 0)).toEqual([0, 39]);
    const half = planTransform({ width: 40, height: 30 }, opts({ rotate: '180' }));
    expect(half).toMatchObject({ width: 40, height: 30 });
    expect(lands(half, 0, 0)).toEqual([39, 29]);
  });

  it('mirrors after rotating, as the picture looks on screen', () => {
    // Rotate right puts the source's top-left at the top-right; mirroring left to right then
    // brings it to the top-left.
    const plan = planTransform(
      { width: 40, height: 30 },
      opts({ rotate: '90', flip: 'horizontal' }),
    );
    expect(lands(plan, 0, 0)).toEqual([0, 0]);
    expect(lands(plan, 39, 0)).toEqual([0, 39]);
    const vertical = planTransform(
      { width: 40, height: 30 },
      opts({ rotate: '90', flip: 'vertical' }),
    );
    expect(lands(vertical, 0, 0)).toEqual([29, 39]);
    const both = planTransform({ width: 40, height: 30 }, opts({ flip: 'both' }));
    expect(lands(both, 0, 0)).toEqual([39, 29]);
  });

  it('crops the centre to the ratio of the rotated picture, at full scale', () => {
    // 400 × 300 turned right is 300 × 400; 16:9 of that is 300 × 169, centred vertically.
    const plan = planTransform({ width: 400, height: 300 }, opts({ rotate: '90', ratio: '16:9' }));
    expect(plan).toMatchObject({ width: 300, height: 169 });
    expect(plan.matrix[0] ** 2 + plan.matrix[1] ** 2).toBeCloseTo(1, 12);
    // Source column 200 (its middle) lands on output row 200 - (400 - 169) / 2 = 84.5.
    expect(applyMatrix(plan.matrix, 200, 0)[1]).toBeCloseTo(84.5, 9);
  });

  it('adds padding on every side after cropping', () => {
    const plan = planTransform({ width: 400, height: 300 }, opts({ ratio: '1:1', padding: 20 }));
    expect(plan).toMatchObject({ width: 340, height: 340, padding: 20 });
    expect(plan.content).toEqual({ width: 300, height: 300 });
    // Source column 50 is the left edge of the centred square; it sits just inside the padding.
    expect(lands(plan, 50, 0)).toEqual([20, 20]);
    expect(lands(plan, 349, 299)).toEqual([319, 319]);
  });

  it('refuses padding that is not a whole number from 0 to 2000', () => {
    for (const padding of [-1, 2001, 1.5, Number.NaN]) {
      expect(() => planTransform({ width: 10, height: 10 }, opts({ padding }))).toThrow(
        'Padding must be a whole number of pixels from 0 to 2000.',
      );
    }
    expect(planTransform({ width: 1, height: 1 }, opts({ padding: 2000 }))).toMatchObject({
      width: 4001,
      height: 4001,
    });
  });

  it('refuses a picture with no pixels', () => {
    expect(() => planTransform({ width: 0, height: 10 }, base)).toThrow();
  });

  it('handles a one-pixel picture with every step', () => {
    const plan = planTransform(
      { width: 1, height: 1 },
      opts({ rotate: '270', flip: 'both', ratio: '9:16', padding: 1 }),
    );
    expect(plan).toMatchObject({ width: 3, height: 3 });
    expect(lands(plan, 0, 0)).toEqual([1, 1]);
  });
});

describe('outputType and qualityFor', () => {
  const all = ['image/jpeg', 'image/png', 'image/webp'] as const;

  it('keeps the input format when it can be written, otherwise PNG', () => {
    expect(outputType({ format: 'keep' }, 'jpeg', all)).toBe('image/jpeg');
    expect(outputType({ format: 'keep' }, 'webp', ['image/jpeg', 'image/png'])).toBe('image/png');
    expect(outputType({ format: 'keep' }, 'gif', all)).toBe('image/png');
    expect(outputType({ format: 'keep' }, null, all)).toBe('image/png');
  });

  it('uses the chosen format', () => {
    expect(outputType({ format: 'jpeg' }, 'png', all)).toBe('image/jpeg');
    expect(outputType({ format: 'webp' }, 'png', ['image/png'])).toBe('image/webp');
  });

  it('uses the slider only for a chosen lossy format', () => {
    expect(qualityFor({ format: 'jpeg', quality: 40 })).toBe(40);
    expect(qualityFor({ format: 'keep', quality: 40 })).toBe(92);
  });
});

describe('fillFor', () => {
  const plan = { width: 100, height: 60, padding: 10 };
  const colours = { paddingColor: '#112233', transparentPadding: false };

  it('paints only the padding band for formats with transparency', () => {
    const fill = fillFor(plan, colours, 'image/png');
    expect(fill?.color).toBe('#112233');
    const area = fill?.rects.reduce((sum, r) => sum + r.width * r.height, 0);
    expect(area).toBe(100 * 60 - 80 * 40);
  });

  it('paints nothing with no padding or transparent padding', () => {
    expect(fillFor({ ...plan, padding: 0 }, colours, 'image/png')).toBeNull();
    expect(fillFor(plan, { ...colours, transparentPadding: true }, 'image/webp')).toBeNull();
  });

  it('fills the whole JPEG canvas, white without padding', () => {
    expect(fillFor(plan, { ...colours, transparentPadding: true }, 'image/jpeg')).toEqual({
      color: '#112233',
      rects: [{ x: 0, y: 0, width: 100, height: 60 }],
    });
    expect(fillFor({ ...plan, padding: 0 }, colours, 'image/jpeg')?.color).toBe('#ffffff');
  });
});

describe('outputName', () => {
  it('adds a suffix and the extension of the format written', () => {
    expect(outputName('beach.JPG', 'image/jpeg')).toBe('beach-transformed.jpg');
    expect(outputName('scan.tiff', 'image/png')).toBe('scan-transformed.png');
    expect(outputName('фото 🌅.webp', 'image/webp')).toBe('фото 🌅-transformed.webp');
    expect(outputName('', 'image/png')).toBe('image-transformed.png');
  });
});

describe('smallestWithRatio', () => {
  it('extends the short side to reach the ratio, never cutting', () => {
    expect(smallestWithRatio({ width: 400, height: 300 }, [1, 1])).toEqual({
      width: 400,
      height: 400,
    });
    expect(smallestWithRatio({ width: 300, height: 400 }, [1, 1])).toEqual({
      width: 400,
      height: 400,
    });
    expect(smallestWithRatio({ width: 1080, height: 1080 }, [16, 9])).toEqual({
      width: 1920,
      height: 1080,
    });
    expect(smallestWithRatio({ width: 1600, height: 900 }, [9, 16])).toEqual({
      width: 1600,
      height: 2844,
    });
  });

  it('leaves a picture already at the ratio, or with no ratio, as it is', () => {
    expect(smallestWithRatio({ width: 1600, height: 900 }, [16, 9])).toEqual({
      width: 1600,
      height: 900,
    });
    expect(smallestWithRatio({ width: 7, height: 3 }, null)).toEqual({ width: 7, height: 3 });
  });

  it('always holds the whole picture, for odd and one-pixel sizes', () => {
    for (const size of [
      { width: 1, height: 1 },
      { width: 1, height: 9 },
      { width: 9, height: 1 },
      { width: 7, height: 3 },
      { width: 1001, height: 999 },
    ]) {
      for (const ratio of [
        [1, 1],
        [4, 5],
        [16, 9],
        [2, 1],
      ] as [number, number][]) {
        const out = smallestWithRatio(size, ratio);
        expect(out.width).toBeGreaterThanOrEqual(size.width);
        expect(out.height).toBeGreaterThanOrEqual(size.height);
        expect(out.width === size.width || out.height === size.height).toBe(true);
      }
    }
  });
});

describe('planTransform reaching a ratio by padding', () => {
  it('pads a landscape picture to a square, keeping every pixel at full size', () => {
    const plan = planTransform(
      { width: 400, height: 300 },
      opts({ ratioFit: 'pad', padRatio: '1:1' }),
    );
    expect(plan).toMatchObject({ width: 400, height: 400, padding: 0 });
    expect(plan.content).toEqual({ width: 400, height: 400 });
    expect(plan.picture).toEqual({ x: 0, y: 50, width: 400, height: 300 });
    expect(lands(plan, 0, 0)).toEqual([0, 50]);
    expect(lands(plan, 399, 299)).toEqual([399, 349]);
  });

  it('pads a portrait picture to a square at the sides', () => {
    const plan = planTransform(
      { width: 300, height: 400 },
      opts({ ratioFit: 'pad', padRatio: '1:1' }),
    );
    expect(plan.picture).toEqual({ x: 50, y: 0, width: 300, height: 400 });
    expect(lands(plan, 0, 0)).toEqual([50, 0]);
  });

  it('puts an odd remainder on whole pixels, the extra one after the picture', () => {
    const plan = planTransform({ width: 7, height: 4 }, opts({ ratioFit: 'pad', padRatio: '1:1' }));
    expect(plan).toMatchObject({ width: 7, height: 7 });
    expect(plan.picture).toEqual({ x: 0, y: 1, width: 7, height: 4 });
    expect(plan.matrix.every((n) => Number.isInteger(n))).toBe(true);
  });

  it('pads after turning, then adds the padding border round the extended canvas', () => {
    const plan = planTransform(
      { width: 400, height: 300 },
      opts({ rotate: '90', ratioFit: 'pad', padRatio: '16:9', padding: 10 }),
    );
    // Turned: 300 × 400; at 16:9 that is 711 × 400; plus 10 on each side.
    expect(plan).toMatchObject({ width: 731, height: 420, padding: 10 });
    expect(plan.content).toEqual({ width: 711, height: 400 });
    expect(plan.picture).toEqual({ x: 215, y: 10, width: 300, height: 400 });
    // The source's top-left corner is the turned picture's top-right.
    expect(lands(plan, 0, 0)).toEqual([514, 10]);
  });

  it('changes nothing for a picture already at the ratio', () => {
    const plan = planTransform(
      { width: 500, height: 500 },
      opts({ ratioFit: 'pad', padRatio: '1:1' }),
    );
    expect(plan).toMatchObject({ width: 500, height: 500 });
    expect(plan.picture).toEqual({ x: 0, y: 0, width: 500, height: 500 });
  });

  it('ignores the choice when no ratio is set', () => {
    const plan = planTransform(
      { width: 400, height: 300 },
      opts({ ratioFit: 'pad', padRatio: 'original' }),
    );
    expect(plan).toMatchObject({ width: 400, height: 300 });
  });

  it('pads to the pad ratio and ignores the hidden crop ratio', () => {
    const plan = planTransform(
      { width: 400, height: 300 },
      opts({ ratio: '16:9', ratioFit: 'pad', padRatio: '1:1' }),
    );
    expect(plan).toMatchObject({ width: 400, height: 400 });
    expect(plan.picture).toEqual({ x: 0, y: 50, width: 400, height: 300 });
  });

  it('crops by default, as before', () => {
    expect(base.ratioFit).toBe('crop');
    const plan = planTransform({ width: 400, height: 300 }, opts({ ratio: '1:1' }));
    expect(plan.picture).toEqual({ x: 0, y: 0, width: 300, height: 300 });
  });
});

describe('fillFor with a padded ratio', () => {
  const colours = { paddingColor: '#ffffff', transparentPadding: false };
  const plan = planTransform(
    { width: 400, height: 300 },
    opts({ ratioFit: 'pad', padRatio: '1:1' }),
  );

  it('paints the bands above and below the picture', () => {
    expect(fillFor(plan, colours, 'image/png')).toEqual({
      color: '#ffffff',
      rects: [
        { x: 0, y: 0, width: 400, height: 50 },
        { x: 0, y: 350, width: 400, height: 50 },
      ],
    });
  });

  it('leaves them transparent when asked, except in JPEG', () => {
    const clear = { ...colours, paddingColor: '#000000', transparentPadding: true };
    expect(fillFor(plan, clear, 'image/webp')).toBeNull();
    expect(fillFor(plan, clear, 'image/jpeg')).toEqual({
      color: '#000000',
      rects: [{ x: 0, y: 0, width: 400, height: 400 }],
    });
  });

  it('paints white behind a JPEG with no border at all', () => {
    const square = planTransform(
      { width: 300, height: 300 },
      opts({ ratioFit: 'pad', padRatio: '1:1' }),
    );
    expect(fillFor(square, { ...colours, paddingColor: '#000000' }, 'image/jpeg')?.color).toBe(
      '#ffffff',
    );
    expect(fillFor(square, colours, 'image/png')).toBeNull();
  });
});

describe('the ratio controls say what they do', () => {
  const shown = (over: Partial<Options>) =>
    Object.entries(fields)
      .filter(([, field]) => isVisible(field, opts(over)))
      .map(([, field]) => field.label);

  it('labels the ratio "Crop to ratio" only while cropping, as before', () => {
    expect(shown({})).toContain('Crop to ratio');
    expect(shown({})).not.toContain('Reach the ratio by');
    expect(shown({ ratio: '1:1' })).toEqual(expect.arrayContaining(['Crop to ratio']));
    expect(shown({ ratio: '1:1' })).not.toContain('Pad to ratio');
  });

  it('labels it "Pad to ratio" when padding out, with no mention of cropping', () => {
    const labels = shown({ ratio: '1:1', ratioFit: 'pad' });
    expect(labels).toContain('Pad to ratio');
    expect(labels).toContain('Reach the ratio by');
    expect(labels).not.toContain('Crop to ratio');
    expect(fields.padRatio.help).not.toMatch(/crop|cut(s|ting)? the/i);
  });

  it('keeps the crop help text of the page as it was', () => {
    expect(fields.ratio.help).toBe(
      'Width to height. Cuts the largest centred area of that shape; nothing is stretched.',
    );
  });
});

describe('crop mode matches the results before padding was added', () => {
  // Values computed with the code on the base branch, before the pad choice existed.
  const cases: [Size, Partial<Options>, object, object | null, object][] = [
    [
      { width: 80, height: 40 },
      { rotate: '90', ratio: '1:1', padding: 5 },
      {
        width: 50,
        height: 50,
        matrix: [0, 1, -1, 0, 45, -15],
        content: { width: 40, height: 40 },
        padding: 5,
      },
      {
        color: '#ffffff',
        rects: [
          { x: 0, y: 0, width: 50, height: 5 },
          { x: 0, y: 45, width: 50, height: 5 },
          { x: 0, y: 5, width: 5, height: 40 },
          { x: 45, y: 5, width: 5, height: 40 },
        ],
      },
      { color: '#ffffff', rects: [{ x: 0, y: 0, width: 50, height: 50 }] },
    ],
    [
      { width: 4000, height: 3000 },
      { ratio: '16:9', flip: 'horizontal' },
      {
        width: 4000,
        height: 2250,
        matrix: [-1, 0, 0, 1, 4000, -375],
        content: { width: 4000, height: 2250 },
        padding: 0,
      },
      null,
      { color: '#ffffff', rects: [{ x: 0, y: 0, width: 4000, height: 2250 }] },
    ],
    [
      { width: 7, height: 3 },
      { rotate: '270', ratio: '4:5', padding: 2, paddingColor: '#ff0000' },
      {
        width: 7,
        height: 8,
        matrix: [0, -1, 1, 0, 2, 7.5],
        content: { width: 3, height: 4 },
        padding: 2,
      },
      {
        color: '#ff0000',
        rects: [
          { x: 0, y: 0, width: 7, height: 2 },
          { x: 0, y: 6, width: 7, height: 2 },
          { x: 0, y: 2, width: 2, height: 4 },
          { x: 5, y: 2, width: 2, height: 4 },
        ],
      },
      { color: '#ff0000', rects: [{ x: 0, y: 0, width: 7, height: 8 }] },
    ],
    [
      { width: 640, height: 480 },
      {},
      {
        width: 640,
        height: 480,
        matrix: [1, 0, 0, 1, 0, 0],
        content: { width: 640, height: 480 },
        padding: 0,
      },
      null,
      { color: '#ffffff', rects: [{ x: 0, y: 0, width: 640, height: 480 }] },
    ],
  ];

  it('plans and paints exactly as before', () => {
    for (const [size, over, plan, png, jpeg] of cases) {
      const options = opts(over);
      const full = planTransform(size, options);
      const { picture, ...now } = full;
      expect(picture).toBeDefined();
      expect({ ...now, matrix: now.matrix.map((n) => n + 0) }).toEqual(plan);
      expect(fillFor(full, options, 'image/png')).toEqual(png);
      expect(fillFor(full, options, 'image/jpeg')).toEqual(jpeg);
      // Called as before, without the new picture rectangle, the result is the same.
      const bare = { width: full.width, height: full.height, padding: full.padding };
      expect(fillFor(bare, options, 'image/png')).toEqual(png);
      expect(fillFor(bare, options, 'image/jpeg')).toEqual(jpeg);
    }
  });
});

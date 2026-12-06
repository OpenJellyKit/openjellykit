import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  background,
  borders,
  encoderQuality,
  outputFormat,
  outputName,
  placement,
  targetSize,
  type Rect,
  type ResizeOptions,
  type ShapeFit,
  type Size,
} from './logic';

const base: ResizeOptions = {
  mode: 'fit',
  width: 1000,
  height: 1000,
  percent: 50,
  allowUpscale: false,
  format: 'same',
  quality: 85,
};

const landscape = { width: 4000, height: 3000 };
const portrait = { width: 3000, height: 4000 };

describe('fit within', () => {
  it('scales down to the tighter constraint, keeping proportions', () => {
    expect(targetSize(landscape, base)).toEqual({ width: 1000, height: 750 });
    expect(targetSize(portrait, base)).toEqual({ width: 750, height: 1000 });
    expect(targetSize(landscape, { ...base, width: 2000, height: 600 })).toEqual({
      width: 800,
      height: 600,
    });
  });

  it('treats 0 as no limit on that side', () => {
    expect(targetSize(landscape, { ...base, width: 800, height: 0 })).toEqual({
      width: 800,
      height: 600,
    });
    expect(targetSize(landscape, { ...base, width: 0, height: 300 })).toEqual({
      width: 400,
      height: 300,
    });
  });

  it('does not enlarge unless allowed', () => {
    const small = { width: 200, height: 100 };
    expect(targetSize(small, base)).toEqual(small);
    expect(targetSize(small, { ...base, allowUpscale: true })).toEqual({
      width: 1000,
      height: 500,
    });
  });

  it('never produces a zero-pixel side', () => {
    expect(targetSize({ width: 10_000, height: 3 }, { ...base, width: 100, height: 100 })).toEqual({
      width: 100,
      height: 1,
    });
  });

  it('needs at least one limit', () => {
    expect(() => targetSize(landscape, { ...base, width: 0, height: 0 })).toThrow(/maximum width/);
  });
});

describe('exact size', () => {
  it('uses the given dimensions even if that distorts the image', () => {
    expect(targetSize(landscape, { ...base, mode: 'exact', width: 500, height: 500 })).toEqual({
      width: 500,
      height: 500,
    });
  });

  it('rounds fractional input and requires both sides', () => {
    expect(targetSize(landscape, { ...base, mode: 'exact', width: 640.6, height: 479.5 })).toEqual({
      width: 641,
      height: 480,
    });
    expect(() => targetSize(landscape, { ...base, mode: 'exact', width: 500, height: 0 })).toThrow(
      ToolError,
    );
  });
});

describe('percentage', () => {
  it('scales both sides', () => {
    expect(targetSize(landscape, { ...base, mode: 'percent', percent: 50 })).toEqual({
      width: 2000,
      height: 1500,
    });
    expect(targetSize(landscape, { ...base, mode: 'percent', percent: 12.5 })).toEqual({
      width: 500,
      height: 375,
    });
    expect(
      targetSize({ width: 100, height: 100 }, { ...base, mode: 'percent', percent: 250 }),
    ).toEqual({
      width: 250,
      height: 250,
    });
  });

  it('rejects zero and negative percentages', () => {
    expect(() => targetSize(landscape, { ...base, mode: 'percent', percent: 0 })).toThrow(
      /greater than zero/,
    );
    expect(() => targetSize(landscape, { ...base, mode: 'percent', percent: -10 })).toThrow(
      ToolError,
    );
  });
});

describe('limits', () => {
  it('rejects sizes a browser cannot draw and images with no pixels', () => {
    expect(() =>
      targetSize(landscape, { ...base, mode: 'exact', width: 20_000, height: 100 }),
    ).toThrow(/too large/);
    expect(() => targetSize(landscape, { ...base, mode: 'percent', percent: 1000 })).toThrow(
      /too large/,
    );
    expect(() => targetSize({ width: 0, height: 10 }, base)).toThrow(/no pixels/);
  });
});

describe('output', () => {
  it('keeps saveable formats and falls back to PNG for the rest', () => {
    expect(outputFormat('image/jpeg', 'same')).toEqual({ mime: 'image/jpeg', extension: 'jpg' });
    expect(outputFormat('IMAGE/WEBP', 'same')).toEqual({ mime: 'image/webp', extension: 'webp' });
    expect(outputFormat('image/gif', 'same')).toEqual({ mime: 'image/png', extension: 'png' });
    expect(outputFormat('', 'same')).toEqual({ mime: 'image/png', extension: 'png' });
    expect(outputFormat('image/png', 'jpeg')).toEqual({ mime: 'image/jpeg', extension: 'jpg' });
  });

  it('keeps a WebP as something this browser can write (Safari cannot write WebP)', () => {
    const safari = ['image/jpeg', 'image/png'] as const;
    const opaque = () => false;
    expect(outputFormat('image/webp', 'same', safari, opaque)).toEqual({
      mime: 'image/jpeg',
      extension: 'jpg',
    });
    expect(outputFormat('image/webp', 'same', safari, () => true)).toEqual({
      mime: 'image/png',
      extension: 'png',
    });
    // Formats it can write are kept, and transparency is not even looked at for them.
    const never = () => {
      throw new Error('not needed');
    };
    expect(outputFormat('image/jpeg', 'same', safari, never).mime).toBe('image/jpeg');
    expect(outputFormat('image/png', 'same', safari, never).mime).toBe('image/png');
    expect(outputFormat('image/gif', 'same', safari, never).mime).toBe('image/png');
    expect(outputFormat('image/webp', 'same', [...safari, 'image/webp'], never).mime).toBe(
      'image/webp',
    );
  });

  it('names files after their new dimensions', () => {
    expect(outputName('holiday.JPG', { width: 800, height: 600 }, 'webp')).toBe(
      'holiday-800x600.webp',
    );
    expect(outputName('archive.tar.png', { width: 1, height: 2 }, 'png')).toBe(
      'archive.tar-1x2.png',
    );
    expect(outputName('noextension', { width: 10, height: 10 }, 'jpg')).toBe(
      'noextension-10x10.jpg',
    );
  });

  it('maps quality to the encoder range and skips it for PNG', () => {
    expect(encoderQuality('image/jpeg', 85)).toBe(0.85);
    expect(encoderQuality('image/webp', 250)).toBe(1);
    expect(encoderQuality('image/jpeg', 0)).toBe(0.01);
    expect(encoderQuality('image/png', 85)).toBeUndefined();
  });
});

/** The area of `target` that `to` and the borders cover, each pixel exactly once. */
function coverage(target: Size, to: Rect): number[] {
  const counts = new Array<number>(target.width * target.height).fill(0);
  for (const r of [to, ...borders(target, to)]) {
    for (let y = r.y; y < r.y + r.height; y++) {
      for (let x = r.x; x < r.x + r.width; x++) {
        counts[y * target.width + x] = (counts[y * target.width + x] ?? 0) + 1;
      }
    }
  }
  return counts;
}

function inside(rect: Rect, bounds: Size): boolean {
  return (
    Number.isInteger(rect.x) &&
    Number.isInteger(rect.y) &&
    Number.isInteger(rect.width) &&
    Number.isInteger(rect.height) &&
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.width >= 1 &&
    rect.height >= 1 &&
    rect.x + rect.width <= bounds.width &&
    rect.y + rect.height <= bounds.height
  );
}

describe('placement when the shape differs', () => {
  const hd = { width: 1920, height: 1080 };

  it('stretch maps the whole picture onto the whole output', () => {
    expect(placement({ width: 4000, height: 3000 }, hd, 'stretch')).toEqual({
      from: { x: 0, y: 0, width: 4000, height: 3000 },
      to: { x: 0, y: 0, width: 1920, height: 1080 },
    });
  });

  it('fill crops the centre of a 4:3 photo to 16:9', () => {
    // 4000 × 3000 at 16:9 keeps 4000 × 2250, so 375 rows go from the top and from the bottom.
    expect(placement({ width: 4000, height: 3000 }, hd, 'fill')).toEqual({
      from: { x: 0, y: 375, width: 4000, height: 2250 },
      to: { x: 0, y: 0, width: 1920, height: 1080 },
    });
  });

  it('fill crops the sides of a landscape photo into a portrait print', () => {
    // 6000 × 4000 into 1200 × 1800 (2:3) keeps 2667 × 4000 from the middle.
    const { from, to } = placement(
      { width: 6000, height: 4000 },
      { width: 1200, height: 1800 },
      'fill',
    );
    expect(from).toEqual({ x: 1666, y: 0, width: 2667, height: 4000 });
    expect(to).toEqual({ x: 0, y: 0, width: 1200, height: 1800 });
  });

  it('fill crops top and bottom of a portrait phone photo into a landscape 4 × 6', () => {
    // 3024 × 4032 into 1800 × 1200 (3:2) keeps 3024 × 2016 from the middle.
    expect(placement({ width: 3024, height: 4032 }, { width: 1800, height: 1200 }, 'fill')).toEqual(
      {
        from: { x: 0, y: 1008, width: 3024, height: 2016 },
        to: { x: 0, y: 0, width: 1800, height: 1200 },
      },
    );
  });

  it('pad fits a 4:3 photo inside a square with equal borders above and below', () => {
    expect(placement({ width: 4000, height: 3000 }, { width: 1080, height: 1080 }, 'pad')).toEqual({
      from: { x: 0, y: 0, width: 4000, height: 3000 },
      to: { x: 0, y: 135, width: 1080, height: 810 },
    });
  });

  it('pad fits a portrait photo inside a landscape output with borders left and right', () => {
    expect(placement({ width: 3000, height: 4000 }, hd, 'pad')).toEqual({
      from: { x: 0, y: 0, width: 3000, height: 4000 },
      to: { x: 555, y: 0, width: 810, height: 1080 },
    });
  });

  it('pad enlarges a small picture to touch the edges', () => {
    expect(placement({ width: 300, height: 100 }, { width: 3000, height: 3000 }, 'pad').to).toEqual(
      {
        x: 0,
        y: 1000,
        width: 3000,
        height: 1000,
      },
    );
  });

  it('equal shapes need neither a crop nor a border, in any mode', () => {
    for (const fit of ['stretch', 'fill', 'pad'] as ShapeFit[]) {
      expect(placement({ width: 3840, height: 2160 }, hd, fit)).toEqual({
        from: { x: 0, y: 0, width: 3840, height: 2160 },
        to: { x: 0, y: 0, width: 1920, height: 1080 },
      });
    }
    expect(borders(hd, { x: 0, y: 0, width: 1920, height: 1080 })).toEqual([]);
  });

  it('keeps at least one pixel of a one-pixel side', () => {
    expect(placement({ width: 1, height: 1000 }, { width: 100, height: 100 }, 'fill').from).toEqual(
      {
        x: 0,
        y: 499,
        width: 1,
        height: 1,
      },
    );
    expect(placement({ width: 1, height: 1000 }, { width: 100, height: 100 }, 'pad').to).toEqual({
      x: 49,
      y: 0,
      width: 1,
      height: 100,
    });
    expect(placement({ width: 1000, height: 1 }, { width: 1, height: 1 }, 'fill').from).toEqual({
      x: 499,
      y: 0,
      width: 1,
      height: 1,
    });
    expect(placement({ width: 500, height: 400 }, { width: 1, height: 1 }, 'pad').to).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
  });

  it('leaves no seam and no overlap for odd sizes', () => {
    const sources = [
      { width: 1, height: 1 },
      { width: 7, height: 3 },
      { width: 3, height: 7 },
      { width: 1001, height: 999 },
      { width: 4000, height: 3000 },
      { width: 1, height: 9 },
    ];
    const targets = [
      { width: 1, height: 1 },
      { width: 5, height: 3 },
      { width: 3, height: 5 },
      { width: 17, height: 11 },
      { width: 31, height: 31 },
      { width: 2, height: 33 },
    ];
    for (const source of sources) {
      for (const target of targets) {
        for (const fit of ['fill', 'pad'] as ShapeFit[]) {
          const { from, to } = placement(source, target, fit);
          expect(inside(from, source)).toBe(true);
          expect(inside(to, target)).toBe(true);
          if (fit === 'fill') expect(to).toEqual({ x: 0, y: 0, ...target });
          if (fit === 'pad') {
            expect(from).toEqual({ x: 0, y: 0, ...source });
            expect(to.width === target.width || to.height === target.height).toBe(true);
            // Borders on opposite sides differ by at most one pixel.
            const left = to.x;
            const right = target.width - to.x - to.width;
            const top = to.y;
            const bottom = target.height - to.y - to.height;
            expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
            expect(Math.abs(top - bottom)).toBeLessThanOrEqual(1);
          }
          expect(coverage(target, to).every((n) => n === 1)).toBe(true);
        }
      }
    }
  });

  it('keeps the proportions within a pixel of rounding', () => {
    const { from } = placement(
      { width: 4000, height: 3000 },
      { width: 1080, height: 1350 },
      'fill',
    );
    expect(Math.abs(from.width / from.height - 1080 / 1350)).toBeLessThan(1 / from.height);
    const { to } = placement({ width: 4000, height: 3000 }, { width: 1080, height: 1350 }, 'pad');
    expect(Math.abs(to.width / to.height - 4 / 3)).toBeLessThan(1 / to.height);
  });

  it('refuses a picture with no pixels', () => {
    expect(() => placement({ width: 0, height: 10 }, hd, 'fill')).toThrow(
      'That image has no pixels.',
    );
  });
});

describe('background', () => {
  const target = { width: 10, height: 10 };
  const to = { x: 0, y: 2, width: 10, height: 6 };
  const pad = { fit: 'pad' as ShapeFit, padColor: '#123456', transparentPad: false };

  it('paints only the borders of a PNG or WebP, in the chosen colour', () => {
    expect(background('image/png', target, to, pad)).toEqual({
      color: '#123456',
      rects: [
        { x: 0, y: 0, width: 10, height: 2 },
        { x: 0, y: 8, width: 10, height: 2 },
      ],
    });
  });

  it('leaves transparent borders unpainted where the format has transparency', () => {
    expect(background('image/webp', target, to, { ...pad, transparentPad: true })).toBeNull();
  });

  it('paints a JPEG all over: the border colour when padding, white otherwise', () => {
    const all = [{ x: 0, y: 0, width: 10, height: 10 }];
    expect(background('image/jpeg', target, to, { ...pad, transparentPad: true })).toEqual({
      color: '#123456',
      rects: all,
    });
    expect(background('image/jpeg', target, to, { ...pad, fit: 'fill' })).toEqual({
      color: '#ffffff',
      rects: all,
    });
    expect(background('image/jpeg', target, to, { ...pad, fit: 'stretch' })).toEqual({
      color: '#ffffff',
      rects: all,
    });
  });

  it('paints nothing for fill or stretch in a format with transparency', () => {
    expect(background('image/png', target, to, { ...pad, fit: 'fill' })).toBeNull();
    expect(background('image/png', target, to, { ...pad, fit: 'stretch' })).toBeNull();
  });

  it('paints nothing when the picture already covers the output', () => {
    expect(background('image/png', target, { x: 0, y: 0, width: 10, height: 10 }, pad)).toBeNull();
  });
});

describe('exact size with fill or pad', () => {
  it('keeps the size asked whatever the source shape', () => {
    for (const source of [
      { width: 4000, height: 3000 },
      { width: 3000, height: 4000 },
      { width: 1, height: 1 },
    ]) {
      expect(targetSize(source, { ...base, mode: 'exact', width: 1800, height: 1200 })).toEqual({
        width: 1800,
        height: 1200,
      });
    }
  });
});

describe('placement at the preset sizes and extreme shapes', () => {
  const targets = [
    { width: 1920, height: 1080 },
    { width: 1080, height: 1080 },
    { width: 3000, height: 3000 },
    { width: 1800, height: 1200 },
    { width: 1200, height: 1800 },
  ];
  const sources = [
    { width: 4032, height: 3024 },
    { width: 3024, height: 4032 },
    { width: 1170, height: 2532 },
    { width: 1400, height: 1400 },
    { width: 16384, height: 1 },
    { width: 1, height: 16384 },
    { width: 10000, height: 7 },
    { width: 3, height: 9999 },
    { width: 1, height: 1 },
  ];

  it('fills: keeps the output size and trims the source to the nearest whole pixel of its shape', () => {
    for (const target of targets) {
      for (const source of sources) {
        const { from, to } = placement(source, target, 'fill');
        expect(to).toEqual({ x: 0, y: 0, ...target });
        expect(inside(from, source)).toBe(true);
        // One side is whole; the other is the exact proportional length, rounded, unless a
        // sliver thinner than a pixel had to keep one.
        const idealWidth = (from.height * target.width) / target.height;
        const idealHeight = (from.width * target.height) / target.width;
        const widthOk = from.width === source.width || Math.abs(from.width - idealWidth) <= 0.5;
        const heightOk =
          from.height === source.height || Math.abs(from.height - idealHeight) <= 0.5;
        expect(widthOk && heightOk).toBe(true);
        if (from.width >= 2 && from.height >= 2) {
          // Centred to the pixel: what is cut from either end differs by at most one.
          const cutX = source.width - from.width;
          const cutY = source.height - from.height;
          expect(Math.abs(from.x - (cutX - from.x))).toBeLessThanOrEqual(1);
          expect(Math.abs(from.y - (cutY - from.y))).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('pads: the whole picture, scaled evenly to touch two edges, centred, borders filling the rest', () => {
    for (const target of targets) {
      for (const source of sources) {
        const { from, to } = placement(source, target, 'pad');
        expect(from).toEqual({ x: 0, y: 0, ...source });
        expect(inside(to, target)).toBe(true);
        expect(to.width === target.width || to.height === target.height).toBe(true);
        const scale = Math.min(target.width / source.width, target.height / source.height);
        expect(Math.abs(to.width - source.width * scale) <= 0.5 || to.width === 1).toBe(true);
        expect(Math.abs(to.height - source.height * scale) <= 0.5 || to.height === 1).toBe(true);
        const left = to.x;
        const right = target.width - to.x - to.width;
        const top = to.y;
        const bottom = target.height - to.y - to.height;
        expect([right - left, bottom - top].every((d) => d === 0 || d === 1)).toBe(true);
        const area = borders(target, to).reduce((sum, r) => sum + r.width * r.height, 0);
        expect(area + to.width * to.height).toBe(target.width * target.height);
      }
    }
  });

  it('gives known answers for landscape into portrait and back', () => {
    // 4:3 into a portrait 4 × 6: keep the middle 2000 columns of 4000.
    expect(
      placement({ width: 4000, height: 3000 }, { width: 1200, height: 1800 }, 'fill').from,
    ).toEqual({ x: 1000, y: 0, width: 2000, height: 3000 });
    // The same photo padded: 1200 × 900 with 450 rows above and below.
    expect(
      placement({ width: 4000, height: 3000 }, { width: 1200, height: 1800 }, 'pad').to,
    ).toEqual({ x: 0, y: 450, width: 1200, height: 900 });
    // A phone screenshot padded into 3000 × 3000: 1386 × 3000, centred with 807 columns each side.
    expect(
      placement({ width: 1170, height: 2532 }, { width: 3000, height: 3000 }, 'pad').to,
    ).toEqual({ x: 807, y: 0, width: 1386, height: 3000 });
  });
});

describe('the page copy about transparency', () => {
  it('says what a padded JPEG does with transparent areas', async () => {
    const { default: meta } = await import('./meta');
    const answer = meta.faq.find((item) => item.q === 'What happens to transparency?')?.a ?? '';
    const jpegPad = background(
      'image/jpeg',
      { width: 4, height: 2 },
      { x: 1, y: 0, width: 2, height: 2 },
      { fit: 'pad', padColor: '#123456', transparentPad: true },
    );
    expect(jpegPad?.color).toBe('#123456');
    expect(answer).toMatch(/border colour when an exact size is padded/);
  });
});

describe('enlarging in Exact size', () => {
  it('gives the size typed even when it is larger than the source and enlarging is off', () => {
    const options: ResizeOptions = {
      ...base,
      mode: 'exact',
      width: 3000,
      height: 3000,
      allowUpscale: false,
    };
    expect(targetSize({ width: 1400, height: 1400 }, options)).toEqual({
      width: 3000,
      height: 3000,
    });
  });
});

describe('enlarging by percentage', () => {
  it('doubles the size at 200% even when enlarging is off', () => {
    const options: ResizeOptions = { ...base, mode: 'percent', percent: 200, allowUpscale: false };
    expect(targetSize({ width: 1600, height: 1200 }, options)).toEqual({
      width: 3200,
      height: 2400,
    });
  });
});

describe('enlarging in Fit within', () => {
  it('stays at the source size with enlarging off and enlarges with it on', () => {
    const options: ResizeOptions = { ...base, mode: 'fit', width: 3000, height: 3000 };
    const small = { width: 1600, height: 1200 };
    expect(targetSize(small, { ...options, allowUpscale: false })).toEqual(small);
    expect(targetSize(small, { ...options, allowUpscale: true })).toEqual({
      width: 3000,
      height: 2250,
    });
  });
});

describe('the page copy about enlarging', () => {
  it('says which modes enlarge whatever the enlarging setting', async () => {
    const { default: meta } = await import('./meta');
    const answer = meta.faq.find((item) => item.q === 'Does resizing reduce quality?')?.a ?? '';
    expect(answer).toMatch(
      /Fit within does not enlarge unless you turn enlarging on; Exact size and a percentage above 100 always give the size asked\./,
    );
  });
});

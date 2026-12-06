import { describe, expect, it } from 'vitest';
import {
  checkArea,
  classNames,
  layoutSheet,
  maxRects,
  MAX_SHEET_SIDE,
  nextPowerOfTwo,
  sheetPrefix,
  spriteCss,
  spriteJson,
  type Sheet,
  type Size,
} from './logic';

const opts = (layout: 'packed' | 'row' | 'column' | 'grid', padding = 0, powerOfTwo = false) => ({
  layout,
  padding,
  powerOfTwo,
});

/** Every frame lies inside the sheet, at least `padding` from its edges and from every other. */
function assertValid(sheet: Sheet, sizes: readonly Size[], padding: number) {
  expect(sheet.frames).toHaveLength(sizes.length);
  sheet.frames.forEach((frame, index) => {
    expect(frame.width).toBe(sizes[index]?.width);
    expect(frame.height).toBe(sizes[index]?.height);
    expect(frame.x).toBeGreaterThanOrEqual(padding);
    expect(frame.y).toBeGreaterThanOrEqual(padding);
    expect(frame.x + frame.width + padding).toBeLessThanOrEqual(sheet.width);
    expect(frame.y + frame.height + padding).toBeLessThanOrEqual(sheet.height);
  });
  for (let i = 0; i < sheet.frames.length; i += 1) {
    for (let j = i + 1; j < sheet.frames.length; j += 1) {
      const a = sheet.frames[i]!;
      const b = sheet.frames[j]!;
      const apart =
        a.x + a.width + padding <= b.x ||
        b.x + b.width + padding <= a.x ||
        a.y + a.height + padding <= b.y ||
        b.y + b.height + padding <= a.y;
      expect(apart, `frames ${i} and ${j} overlap`).toBe(true);
    }
  }
}

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

describe('nextPowerOfTwo', () => {
  it('rounds up to a power of two', () => {
    expect([0, 1, 2, 3, 64, 65, 4096].map(nextPowerOfTwo)).toEqual([1, 1, 2, 4, 64, 128, 4096]);
  });
});

describe('layoutSheet', () => {
  it('returns an empty sheet for no images', () => {
    expect(layoutSheet([], opts('packed'))).toEqual({ width: 0, height: 0, frames: [] });
  });

  it('lays a row left to right in order, with padding between and around', () => {
    const sheet = layoutSheet(
      [
        { width: 10, height: 20 },
        { width: 30, height: 5 },
      ],
      opts('row', 2),
    );
    expect(sheet).toEqual({
      width: 2 + 10 + 2 + 30 + 2,
      height: 2 + 20 + 2,
      frames: [
        { x: 2, y: 2, width: 10, height: 20 },
        { x: 14, y: 2, width: 30, height: 5 },
      ],
    });
  });

  it('lays a column top to bottom in order', () => {
    const sheet = layoutSheet(
      [
        { width: 10, height: 20 },
        { width: 30, height: 5 },
      ],
      opts('column'),
    );
    expect(sheet.width).toBe(30);
    expect(sheet.height).toBe(25);
    expect(sheet.frames[1]).toEqual({ x: 0, y: 20, width: 30, height: 5 });
  });

  it('lays a grid of equal cells, row by row', () => {
    const sizes = Array.from({ length: 5 }, () => ({ width: 16, height: 8 }));
    const sheet = layoutSheet(sizes, opts('grid', 1));
    // Five frames: three columns, two rows.
    expect(sheet.width).toBe(1 + 3 * 17);
    expect(sheet.height).toBe(1 + 2 * 9);
    expect(sheet.frames[3]).toEqual({ x: 1, y: 10, width: 16, height: 8 });
    expect(sheet.frames[2]).toEqual({ x: 35, y: 1, width: 16, height: 8 });
  });

  it('packs four equal squares into a square', () => {
    const sizes = Array.from({ length: 4 }, () => ({ width: 32, height: 32 }));
    const sheet = layoutSheet(sizes, opts('packed'));
    expect(sheet.width).toBe(64);
    expect(sheet.height).toBe(64);
    assertValid(sheet, sizes, 0);
  });

  it('packs a single image tightly', () => {
    expect(layoutSheet([{ width: 7, height: 3 }], opts('packed', 1))).toEqual({
      width: 9,
      height: 5,
      frames: [{ x: 1, y: 1, width: 7, height: 3 }],
    });
  });

  it('packs mixed sizes with no overlap and little waste', () => {
    const random = seeded(7);
    const sizes = Array.from({ length: 60 }, () => ({
      width: 8 + Math.floor(random() * 120),
      height: 8 + Math.floor(random() * 120),
    }));
    for (const padding of [0, 3]) {
      const sheet = layoutSheet(sizes, opts('packed', padding));
      assertValid(sheet, sizes, padding);
      const used = sizes.reduce((sum, size) => sum + size.width * size.height, 0);
      expect(used / (sheet.width * sheet.height)).toBeGreaterThan(0.6);
    }
  });

  it('packs many images quickly', () => {
    const random = seeded(99);
    const sizes = Array.from({ length: 500 }, () => ({
      width: 8 + Math.floor(random() * 56),
      height: 8 + Math.floor(random() * 56),
    }));
    const started = performance.now();
    const sheet = layoutSheet(sizes, opts('packed', 2));
    expect(performance.now() - started).toBeLessThan(3000);
    assertValid(sheet, sizes, 2);
  });

  it('rounds up to powers of two when asked', () => {
    const sheet = layoutSheet([{ width: 100, height: 30 }], opts('row', 0, true));
    expect(sheet).toMatchObject({ width: 128, height: 32 });
  });

  it('refuses a sheet past 4096 pixels', () => {
    const wide = Array.from({ length: 5 }, () => ({ width: 1000, height: 10 }));
    expect(() => layoutSheet(wide, opts('row'))).toThrow(
      `The sprites need a 5000 × 10 sheet, larger than the ${MAX_SHEET_SIDE} × ${MAX_SHEET_SIDE} pixels every browser can draw.`,
    );
    expect(() => layoutSheet([{ width: 4097, height: 1 }], opts('packed'))).toThrow('4097 × 1');
    // 4096 is itself a power of two, so rounding up never pushes a fitting sheet over.
    expect(layoutSheet([{ width: 3000, height: 1 }], opts('row', 0, true)).width).toBe(4096);
    const many = Array.from({ length: 20 }, () => ({ width: 1000, height: 1000 }));
    expect(() => layoutSheet(many, opts('packed'))).toThrow('larger than the 4096');
  });

  it('accepts a sheet of exactly 4096', () => {
    expect(layoutSheet([{ width: 4096, height: 4096 }], opts('packed')).width).toBe(4096);
  });

  it('refuses bad padding', () => {
    const message = 'Padding must be a whole number of pixels from 0 to 64.';
    expect(() => layoutSheet([{ width: 1, height: 1 }], opts('row', -1))).toThrow(message);
    expect(() => layoutSheet([{ width: 1, height: 1 }], opts('row', 65))).toThrow(message);
    expect(() => layoutSheet([{ width: 1, height: 1 }], opts('row', 1.5))).toThrow(message);
  });
});

describe('maxRects', () => {
  it('fails when an item is wider than the strip', () => {
    expect(maxRects([{ width: 10, height: 1 }], 9)).toBeNull();
  });
  it('fills a strip left to right before going down', () => {
    expect(
      maxRects(
        [
          { width: 5, height: 5 },
          { width: 5, height: 5 },
          { width: 5, height: 5 },
        ],
        10,
      ),
    ).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 0, y: 5 },
    ]);
  });
});

describe('names', () => {
  it('makes a safe prefix', () => {
    expect(sheetPrefix('icons')).toBe('icons');
    expect(sheetPrefix('  My Icons! ')).toBe('my-icons');
    expect(sheetPrefix('')).toBe('sprite');
    expect(sheetPrefix('3d')).toBe('sprite-3d');
    expect(sheetPrefix('图标')).toBe('sprite');
  });

  it('makes one unique class per file', () => {
    expect(
      classNames(
        ['Home.png', 'arrow left.svg', 'Café.png', '猫.png', 'home.gif', '__proto__.png'],
        'ic',
      ),
    ).toEqual(['ic-home', 'ic-arrow-left', 'ic-cafe', 'ic-4', 'ic-home-2', 'ic-__proto__']);
  });
});

describe('spriteCss', () => {
  it('writes a shared rule and one rule per sprite', () => {
    const sheet = layoutSheet(
      [
        { width: 16, height: 16 },
        { width: 24, height: 8 },
      ],
      opts('row'),
    );
    const css = spriteCss(sheet, ['icons-a', 'icons-b'], 'icons');
    expect(css).toContain(
      '.icons {\n  display: inline-block;\n  background-image: url("icons.png");',
    );
    expect(css).toContain(
      '.icons-a {\n  width: 16px;\n  height: 16px;\n  background-position: 0 0;\n}',
    );
    expect(css).toContain(
      '.icons-b {\n  width: 24px;\n  height: 8px;\n  background-position: -16px 0;\n}',
    );
  });
});

describe('spriteJson', () => {
  it('maps each file name to its frame', () => {
    const sheet = layoutSheet(
      [
        { width: 16, height: 16 },
        { width: 4, height: 4 },
        { width: 4, height: 4 },
      ],
      opts('row'),
    );
    const parsed = JSON.parse(spriteJson(sheet, ['a.png', '__proto__', 'a.png'], 'x')) as {
      frames: Record<string, { frame: unknown; sourceSize: unknown }>;
      meta: { image: string; size: unknown };
    };
    expect(Object.keys(parsed.frames)).toHaveLength(3);
    expect(Object.keys(parsed.frames)).toContain('__proto__');
    expect(parsed.frames['a.png']?.frame).toEqual({ x: 0, y: 0, w: 16, h: 16 });
    expect(parsed.meta).toEqual({ image: 'x.png', size: { w: 24, h: 16 }, scale: '1' });
  });
});

describe('checkArea', () => {
  // Called after each decode, so photos that can never fit are refused before all are held.
  it('refuses images whose pixels alone exceed the largest sheet', () => {
    const photo = { width: 4000, height: 3000 };
    expect(() => checkArea([photo])).not.toThrow();
    expect(() => checkArea([photo, photo])).toThrow(
      `These images hold more pixels than fit on one ${MAX_SHEET_SIDE} × ${MAX_SHEET_SIDE} sheet.`,
    );
  });
  it('refuses a single image wider or taller than the sheet', () => {
    expect(() => checkArea([{ width: 1, height: 4097 }])).toThrow('larger than the 4096');
  });
  it('accepts exactly a full sheet', () => {
    expect(() => checkArea([{ width: 4096, height: 4096 }])).not.toThrow();
  });
});

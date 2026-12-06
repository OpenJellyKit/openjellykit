import { describe, expect, it } from 'vitest';
import {
  num,
  patternCss,
  patternCssBlock,
  patternSvg,
  tileShapes,
  type PatternSpec,
  type TileShape,
} from './index';

const spec = (patch: Partial<PatternSpec> = {}): PatternSpec => ({
  kind: 'dots',
  size: 20,
  weight: 50,
  direction: 'horizontal',
  stagger: false,
  ...patch,
});

function area(shape: TileShape): number {
  switch (shape.type) {
    case 'rect':
      return shape.width * shape.height;
    case 'circle':
      return Math.PI * shape.r * shape.r;
    case 'polygon': {
      let sum = 0;
      shape.points.forEach(([x1, y1], index) => {
        const [x2, y2] = shape.points[(index + 1) % shape.points.length] ?? [0, 0];
        sum += x1 * y2 - x2 * y1;
      });
      return Math.abs(sum) / 2;
    }
    case 'wave':
      return 0;
  }
}

function inside(shape: TileShape, x: number, y: number): boolean {
  switch (shape.type) {
    case 'rect':
      return (
        x >= shape.x && x <= shape.x + shape.width && y >= shape.y && y <= shape.y + shape.height
      );
    case 'circle':
      return (x - shape.cx) ** 2 + (y - shape.cy) ** 2 <= shape.r ** 2;
    case 'polygon': {
      let hit = false;
      const p = shape.points;
      for (let i = 0, j = p.length - 1; i < p.length; j = i, i += 1) {
        const [xi, yi] = p[i] ?? [0, 0];
        const [xj, yj] = p[j] ?? [0, 0];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    }
    case 'wave':
      return false;
  }
}

const covered = (shapes: TileShape[], x: number, y: number) =>
  shapes.some((shape) => inside(shape, x, y));

describe('num', () => {
  it('rounds to three decimals without trailing zeros or a negative zero', () => {
    expect(num(1.23456)).toBe('1.235');
    expect(num(10)).toBe('10');
    expect(num(-0.0001)).toBe('0');
    expect(num(14.1421356)).toBe('14.142');
  });
});

describe('tileShapes', () => {
  it('covers the weight fraction of the tile for every stripe direction', () => {
    for (const direction of ['horizontal', 'vertical', 'diagonal-up', 'diagonal-down'] as const)
      for (const weight of [5, 30, 50, 95]) {
        const shapes = tileShapes(spec({ kind: 'stripes', direction, weight, size: 40 }));
        const total = shapes.reduce((sum, shape) => sum + area(shape), 0);
        expect(total).toBeCloseTo((weight / 100) * 1600, 6);
      }
  });

  it('draws diagonal stripes that continue across tile edges', () => {
    const size = 40;
    const t = 0.3 * size;
    const up = tileShapes(spec({ kind: 'stripes', direction: 'diagonal-up', weight: 30, size }));
    const down = tileShapes(
      spec({ kind: 'stripes', direction: 'diagonal-down', weight: 30, size }),
    );
    for (let x = 0.37; x < size; x += 1.3)
      for (let y = 0.61; y < size; y += 1.7) {
        const band = (value: number) => ((value % size) + size) % size < t;
        expect(covered(up, x, y)).toBe(band(x + y));
        expect(covered(down, x, y)).toBe(band(size - x + y));
      }
  });

  it('fills half the tile with checks and with zigzag', () => {
    for (const kind of ['checks', 'zigzag'] as const) {
      const shapes = tileShapes(spec({ kind, size: 32 }));
      expect(shapes.reduce((sum, shape) => sum + area(shape), 0)).toBeCloseTo(512, 6);
    }
  });

  it('places one dot, or five with stagger, and keeps staggered dots apart', () => {
    expect(tileShapes(spec())).toEqual([{ type: 'circle', cx: 10, cy: 10, r: 5 }]);
    const staggered = tileShapes(spec({ stagger: true, weight: 95 }));
    expect(staggered).toHaveLength(5);
    const r = staggered[0]?.type === 'circle' ? staggered[0].r : 0;
    // Centre to corner is size / √2; two radii must fit inside it.
    expect(2 * r).toBeLessThan(20 / Math.SQRT2);
  });

  it('draws grid lines along the top and left edges', () => {
    expect(tileShapes(spec({ kind: 'grid', size: 40, weight: 10 }))).toEqual([
      { type: 'rect', x: 0, y: 0, width: 2, height: 40 },
      { type: 'rect', x: 0, y: 0, width: 40, height: 2 },
    ]);
  });

  it('keeps a wave inside the tile vertically and repeats it every tile', () => {
    const [wave] = tileShapes(spec({ kind: 'waves', size: 40, weight: 95 }));
    expect(wave).toEqual({
      type: 'wave',
      d: 'M -40 20 Q -30 0 -20 20 T 0 20 T 20 20 T 40 20 T 60 20 T 80 20',
      width: 19,
    });
  });

  it('clamps an out-of-range weight instead of making a mark vanish', () => {
    expect(tileShapes(spec({ kind: 'stripes', weight: 0 }))[0]).toMatchObject({ height: 1 });
    expect(tileShapes(spec({ kind: 'stripes', weight: 400 }))[0]).toMatchObject({ height: 19 });
    expect(tileShapes(spec({ kind: 'stripes', weight: Number.NaN }))[0]).toMatchObject({
      height: 10,
    });
  });

  it('rejects a tile size outside the range', () => {
    for (const size of [0, 3, 1001, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => tileShapes(spec({ size }))).toThrow(
        'The tile size must be a number of pixels from 4 to 1000.',
      );
  });
});

describe('patternSvg', () => {
  it('writes one seamless tile', () => {
    expect(
      patternSvg(spec({ kind: 'checks', size: 10 }), {
        foreground: '#112233',
        background: '#FFFFFF',
      }),
    ).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10">' +
        '<rect width="10" height="10" fill="#ffffff"/>' +
        '<rect x="5" y="0" width="5" height="5" fill="#112233"/>' +
        '<rect x="0" y="5" width="5" height="5" fill="#112233"/></svg>',
    );
  });

  it('repeats the tile with a pattern element and leaves a transparent background out', () => {
    const svg = patternSvg(spec({ size: 10 }), { foreground: '#000000', background: null }, 3);
    expect(svg).toContain('width="30" height="30" viewBox="0 0 30 30"');
    expect(svg).toContain(
      '<pattern id="tile" width="10" height="10" patternUnits="userSpaceOnUse">',
    );
    expect(svg).toContain('<circle cx="5" cy="5" r="2.5" fill="#000000"/>');
    expect(svg).not.toContain('<rect width="10"');
  });

  it('refuses a color that is not #rrggbb, so nothing can be injected into the markup', () => {
    expect(() => patternSvg(spec(), { foreground: '"/><script>', background: null })).toThrow(
      '“"/><script>” is not a color in #rrggbb form.',
    );
    expect(() => patternSvg(spec(), { foreground: '#000000', background: 'red' })).toThrow(
      '“red” is not a color in #rrggbb form.',
    );
  });

  it('refuses a repeat count outside 1 to 16', () => {
    for (const repeat of [0, 17, 1.5])
      expect(() => patternSvg(spec(), { foreground: '#000000', background: null }, repeat)).toThrow(
        'The number of tiles across must be a whole number from 1 to 16.',
      );
  });
});

describe('patternCss', () => {
  it('writes dots as a radial gradient with a one-pixel soft edge', () => {
    expect(patternCss(spec(), '#0B7C78')).toEqual({
      image: 'radial-gradient(circle at center, #0b7c78 4.5px, transparent 5.5px)',
      position: '0 0',
      size: '20px 20px',
    });
  });

  it('offsets the second dot layer by half a tile when staggered', () => {
    const css = patternCss(spec({ stagger: true, weight: 40 }), '#000000');
    expect(css.position).toBe('0 0, 10px 10px');
    expect(css.image.split('radial-gradient')).toHaveLength(3);
  });

  it('writes straight and diagonal stripes', () => {
    expect(patternCss(spec({ kind: 'stripes', weight: 25 }), '#000000').image).toBe(
      'linear-gradient(to bottom, #000000 0 25%, transparent 25%)',
    );
    expect(
      patternCss(spec({ kind: 'stripes', direction: 'vertical', weight: 25 }), '#000000').image,
    ).toBe('linear-gradient(to right, #000000 0 25%, transparent 25%)');
    expect(
      patternCss(spec({ kind: 'stripes', direction: 'diagonal-up', weight: 30 }), '#000000').image,
    ).toBe(
      'linear-gradient(135deg, #000000 0 15%, transparent 15% 50%, #000000 50% 65%, transparent 65%)',
    );
    expect(
      patternCss(spec({ kind: 'stripes', direction: 'diagonal-down', weight: 30 }), '#000000')
        .image,
    ).toContain('linear-gradient(225deg,');
  });

  it('matches the SVG geometry for diagonal stripes', () => {
    // A 135deg gradient on a square tile places (x, y) at (x + y) / 2size.
    const size = 50;
    const shapes = tileShapes(
      spec({ kind: 'stripes', direction: 'diagonal-up', weight: 30, size }),
    );
    for (let x = 0.5; x < size; x += 2.1)
      for (let y = 0.5; y < size; y += 1.9) {
        const p = ((x + y) / (2 * size)) * 100;
        const css = p < 15 || (p >= 50 && p < 65);
        expect(covered(shapes, x, y)).toBe(css);
      }
  });

  it('writes checks, grid and zigzag', () => {
    expect(patternCss(spec({ kind: 'checks' }), '#000000').image).toBe(
      'conic-gradient(#000000 0 25%, transparent 0 50%, #000000 0 75%, transparent 0)',
    );
    expect(patternCss(spec({ kind: 'grid', weight: 10 }), '#000000').image).toBe(
      'linear-gradient(to right, #000000 0 5%, transparent 5%), linear-gradient(to bottom, #000000 0 5%, transparent 5%)',
    );
    expect(patternCss(spec({ kind: 'zigzag' }), '#000000').position).toBe(
      '-10px 0, -10px 0, 0 0, 0 0',
    );
  });

  it('refuses waves', () => {
    expect(() => patternCss(spec({ kind: 'waves' }), '#000000')).toThrow(
      'Waves cannot be drawn with CSS gradients. Choose another pattern.',
    );
  });
});

describe('patternCssBlock', () => {
  it('writes a complete block and leaves out defaults', () => {
    expect(
      patternCssBlock(spec({ kind: 'checks', size: 16 }), {
        foreground: '#000000',
        background: '#ffffff',
      }),
    ).toBe(
      'background-color: #ffffff;\n' +
        'background-image: conic-gradient(#000000 0 25%, transparent 0 50%, #000000 0 75%, transparent 0);\n' +
        'background-size: 16px 16px;',
    );
  });

  it('includes positions when a layer is offset, and no color when transparent', () => {
    const block = patternCssBlock(spec({ kind: 'zigzag' }), {
      foreground: '#000000',
      background: null,
    });
    expect(block).not.toContain('background-color');
    expect(block).toContain('background-position: -10px 0, -10px 0, 0 0, 0 0;');
  });

  it('handles the largest tile', () => {
    expect(patternCss(spec({ size: 1000 }), '#000000').size).toBe('1000px 1000px');
  });
});

describe('hostile and boundary input', () => {
  const kinds = ['dots', 'stripes', 'checks', 'grid', 'zigzag', 'waves'] as const;
  const directions = ['horizontal', 'vertical', 'diagonal-up', 'diagonal-down'] as const;

  it('writes finite numbers for every kind, direction and extreme size or weight', () => {
    for (const kind of kinds)
      for (const direction of directions)
        for (const size of [4, 7, 1000])
          for (const weight of [Number.NaN, -10, 5, 95, 500]) {
            const shape = spec({ kind, direction, size, weight, stagger: true });
            const svg = patternSvg(shape, { foreground: '#ABCDEF', background: null }, 3);
            expect(svg).not.toMatch(/NaN|undefined|Infinity/);
            if (kind !== 'waves')
              expect(
                patternCssBlock(shape, { foreground: '#abcdef', background: '#000000' }),
              ).not.toMatch(/NaN|undefined|Infinity/);
          }
  });

  it('refuses shorthand, named, full-width or CSS-breaking colors', () => {
    for (const bad of ['#abc', 'red', '#abcdef;}', '#abcdeg', ' #abcdef', '#ａｂｃｄｅｆ'])
      expect(() => patternCss(spec(), bad)).toThrow('#rrggbb');
  });

  it('refuses a fractional, zero or infinite repeat and a non-finite size', () => {
    for (const repeat of [0, 1.5, Number.POSITIVE_INFINITY, 17])
      expect(() =>
        patternSvg(spec(), { foreground: '#000000', background: null }, repeat),
      ).toThrow();
    expect(() => tileShapes(spec({ size: Number.NaN }))).toThrow();
  });
});

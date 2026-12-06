import { describe, expect, it } from 'vitest';
import { isToolError } from '@/lib/errors';
import {
  channelsIn,
  check,
  fallback,
  inspect,
  isInside,
  MAX_COLORS,
  p3Css,
  readColor,
  splitLines,
} from './logic';
import { s } from './strings';

function errorOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (isToolError(error)) return error.message;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('gamut membership', () => {
  it('puts the sRGB primaries inside all three spaces', () => {
    for (const text of ['#ff0000', '#00ff00', '#0000ff', 'white', 'black', 'teal']) {
      const color = readColor(text);
      expect(isInside(color, 'rgb')).toBe(true);
      expect(isInside(color, 'p3')).toBe(true);
      expect(isInside(color, 'rec2020')).toBe(true);
    }
  });

  it('puts the Display P3 primaries outside sRGB but inside P3', () => {
    for (const text of [
      'color(display-p3 1 0 0)',
      'color(display-p3 0 1 0)',
      'color(display-p3 0 0 1)',
    ]) {
      const color = readColor(text);
      expect(isInside(color, 'rgb')).toBe(false);
      expect(isInside(color, 'p3')).toBe(true);
    }
    expect(isInside(readColor('color(display-p3 0 1 0)'), 'rec2020')).toBe(true);
    expect(isInside(readColor('color(display-p3 0 0 1)'), 'rec2020')).toBe(true);
  });

  it('knows the P3 red lies just beyond the red-green edge of Rec. 2020', () => {
    // P3 red is x 0.680, y 0.320; the Rec. 2020 edge from red (0.708, 0.292) to
    // green (0.170, 0.797) passes y 0.318 at that x, just below it.
    const [, , b] = channelsIn(readColor('color(display-p3 1 0 0)'), 'rec2020');
    expect(b).toBeLessThan(0);
    expect(b).toBeGreaterThan(-0.01);
  });

  it('knows the P3 red in sRGB has a red channel above 1 (about 1.093 gamma-encoded)', () => {
    const [r, g, b] = channelsIn(readColor('color(display-p3 1 0 0)'), 'rgb');
    expect(r).toBeGreaterThan(1.09);
    expect(r).toBeLessThan(1.1);
    expect(g).toBeLessThan(0);
    expect(b).toBeLessThan(0);
  });

  it('puts the Rec. 2020 green outside P3', () => {
    const color = readColor('color(rec2020 0 1 0)');
    expect(isInside(color, 'p3')).toBe(false);
    expect(isInside(color, 'rec2020')).toBe(true);
  });

  it('finds a color no screen gamut holds', () => {
    const color = readColor('oklch(70% 0.6 150)');
    expect(isInside(color, 'rec2020')).toBe(false);
  });

  it('is not thrown by rounding at the edge of a space', () => {
    expect(isInside(readColor('color(display-p3 1 1 1)'), 'rgb')).toBe(true);
    expect(isInside(readColor('color(rec2020 1 0 0)'), 'rec2020')).toBe(true);
    expect(isInside(readColor('rgb(255 255 255)'), 'rgb')).toBe(true);
  });
});

describe('fallbacks', () => {
  it('leaves a color that fits unchanged', () => {
    const result = check('x', '#0b7c78', 'map');
    expect(result.srgb).toBe('#0b7c78');
    expect(result.srgbShift).toBeLessThan(0.01);
  });

  it('clips P3 red to plain sRGB red', () => {
    expect(check('x', 'color(display-p3 1 0 0)', 'clip').srgb).toBe('#ff0000');
  });

  it('maps by chroma into the gamut, keeping lightness close', () => {
    const color = readColor('color(display-p3 0 1 0)');
    const mapped = fallback(color, 'rgb', 'map');
    expect(mapped.every((v) => v >= 0 && v <= 1)).toBe(true);
    const result = check('x', 'color(display-p3 0 1 0)', 'map');
    expect(result.srgbShift).toBeGreaterThan(0);
    // Mapping keeps hue, so the result is still clearly green.
    expect(mapped[1]).toBeGreaterThan(mapped[0]);
    expect(mapped[1]).toBeGreaterThan(mapped[2]);
  });

  it('writes the P3 fallback as CSS', () => {
    expect(check('x', '#ffffff', 'map').p3).toBe('color(display-p3 1 1 1)');
    expect(check('x', 'black', 'map').p3).toBe('color(display-p3 0 0 0)');
    expect(p3Css([0.5, 0.12345, 0])).toBe('color(display-p3 0.5 0.1235 0)');
    expect(check('x', 'color(rec2020 0 1 0)', 'map').p3).toMatch(/^color\(display-p3 [\d. ]+\)$/);
  });

  it('flags translucent colors', () => {
    expect(check('x', 'rgb(0 0 0 / 0.5)', 'map').translucent).toBe(true);
    expect(check('x', 'red', 'map').translucent).toBe(false);
  });
});

describe('reading input', () => {
  it('reads bare hex, none channels and names', () => {
    expect(check('x', '0b7c78', 'map').srgb).toBe('#0b7c78');
    expect(check('x', 'oklch(none none none)', 'map').srgb).toBe('#000000');
    expect(check('x', 'rebeccapurple', 'map').srgb).toBe('#663399');
  });

  it('clamps rgb(), hsl() and hwb() channels as CSS does, but not color(srgb …)', () => {
    for (const [text, hex] of [
      ['rgb(300 0 0)', '#ff0000'],
      ['rgba(-20, 0, 0, 1)', '#000000'],
      ['hsl(0 150% 50%)', '#ff0000'],
      ['hsla(120deg 50% 120%)', '#ffffff'],
      ['hwb(0 -10% 0%)', '#ff0000'],
    ] as const) {
      const result = check('x', text, 'map');
      expect(result.inside.rgb).toBe(true);
      expect(result.srgb).toBe(hex);
    }
    expect(check('x', 'color(srgb 1.2 0 0)', 'map').inside.rgb).toBe(false);
  });

  it('splits token lines, comments and semicolons', () => {
    expect(splitLines('--a: red;\n\n/* note */\n  blue  \r\n// x\n__proto__: #fff')).toEqual([
      { label: '--a', text: 'red' },
      { label: 'blue', text: 'blue' },
      { label: '__proto__', text: '#fff' },
    ]);
  });

  it('refuses empty, overlong and unknown input in words', () => {
    expect(errorOf(() => readColor('  '))).toBe(s.empty);
    expect(errorOf(() => readColor('#'.repeat(201)))).toBe(s.tooLong);
    expect(errorOf(() => readColor('🎨'))).toBe(s.notAColor('🎨'));
    expect(errorOf(() => inspect('\n\n', { method: 'map' }))).toBe(s.empty);
    expect(errorOf(() => inspect('red\n'.repeat(MAX_COLORS + 1), { method: 'map' }))).toBe(
      s.tooMany(MAX_COLORS + 1, MAX_COLORS),
    );
  });
});

describe('readout', () => {
  it('reports one color as rows', () => {
    const readout = inspect('color(display-p3 0 1 0)', { method: 'map' });
    expect(readout.summary?.text).toBe(s.fitsP3);
    expect(readout.summary?.tone).toBe('warn');
    const rows = readout.sections[0];
    expect(rows?.kind === 'rows' && rows.rows.map((r) => r.value)).toEqual([
      s.outside,
      s.inside,
      s.inside,
    ]);
  });

  it('says when a color is inside sRGB or outside everything', () => {
    expect(inspect('red', { method: 'map' }).summary?.text).toBe(s.fitsSrgb);
    expect(inspect('color(rec2020 0 1 0)', { method: 'clip' }).summary?.text).toBe(s.fitsRec2020);
    expect(inspect('oklch(70% 0.6 150)', { method: 'map' }).summary?.text).toBe(s.fitsNone);
  });

  it('reports a list as a table and marks the lines that are not colors', () => {
    const readout = inspect('--a: red;\n--b: color(display-p3 0 1 0);\n--c: nonsense;\n日本: 青', {
      method: 'map',
    });
    expect(readout.summary?.text).toBe(s.listSummaryUnreadable(2, 1, 2));
    const table = readout.sections[0];
    expect(table?.kind).toBe('table');
    if (table?.kind !== 'table') return;
    expect(table.rows).toHaveLength(4);
    expect(table.rows[0]?.slice(0, 5)).toEqual(['--a', s.inside, s.inside, s.inside, '#ff0000']);
    expect(table.rows[2]?.[1]).toBe(s.unreadable);
    expect(table.rows[3]?.[0]).toBe('日本');
  });

  it('handles the largest list allowed quickly', () => {
    const text = Array.from({ length: MAX_COLORS }, (_, i) => `oklch(70% 0.3 ${i})`).join('\n');
    const started = Date.now();
    const readout = inspect(text, { method: 'map' });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(readout.sections[0]?.kind === 'table' && readout.sections[0].rows).toHaveLength(
      MAX_COLORS,
    );
  });
});

import { average, converter, formatHex, interpolate } from 'culori';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import { colorMixCss, mixColors, mixCoords, mixReadout, mixScale } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base: Options = defaultValues(fields);

function two(a: string, b: string, wa: number, wb: number, space: Options['space']): Options {
  return { ...base, count: '2', color1: a, color2: b, weight1: wa, weight2: wb, space };
}

describe('mixColors: known answers', () => {
  it('red and blue half and half in sRGB is purple #800080', () => {
    expect(mixColors(two('#ff0000', '#0000ff', 50, 50, 'srgb')).hex).toBe('#800080');
  });

  it('black and white in OKLab give a perceptual middle gray #636363', () => {
    expect(mixColors(two('#000000', '#ffffff', 1, 1, 'oklab')).hex).toBe('#636363');
  });

  it('black and white in linear sRGB give the physical half, #bcbcbc', () => {
    expect(mixColors(two('#000000', '#ffffff', 50, 50, 'linear')).hex).toBe('#bcbcbc');
  });

  it('weights are relative and a zero weight leaves that color out', () => {
    const a = mixColors(two('#e11d48', '#2563eb', 1, 3, 'oklab')).hex;
    const b = mixColors(two('#e11d48', '#2563eb', 25, 75, 'oklab')).hex;
    expect(a).toBe(b);
    expect(mixColors(two('#e11d48', '#2563eb', 100, 0, 'oklch')).hex).toBe('#e11d48');
  });

  it('matches an independent interpolation in every space, at several ratios', () => {
    const modes = {
      srgb: 'rgb',
      linear: 'lrgb',
      oklab: 'oklab',
      lab: 'lab',
      oklch: 'oklch',
      lch: 'lch',
    } as const;
    const pairs = [
      ['#e11d48', '#2563eb'],
      ['#ffcc00', '#00aa88'],
      ['#ff0000', '#00ff00'],
    ] as const;
    for (const [space, mode] of Object.entries(modes) as [Options['space'], string][]) {
      for (const [a, b] of pairs) {
        for (const t of [0.25, 0.5, 0.8]) {
          const expected = formatHex(
            converter('rgb')(interpolate([a, b], mode as 'rgb')(t)) as never,
          );
          const mixed = mixColors(two(a, b, 1 - t, t, space));
          if (!mixed.mapped) expect(mixed.hex, `${space} ${a} ${b} ${t}`).toBe(expected);
        }
      }
    }
  });

  it('three colors in a rectangular space are their plain average', () => {
    const colors: [string, string, string] = ['#e11d48', '#2563eb', '#facc15'];
    const options: Options = {
      ...base,
      count: '3',
      color1: colors[0],
      color2: colors[1],
      color3: colors[2],
      weight1: 10,
      weight2: 10,
      weight3: 10,
      space: 'oklab',
    };
    const expected = formatHex(converter('rgb')(average(colors, 'oklab')) as never);
    expect(mixColors(options).hex).toBe(expected);
  });
});

describe('hue handling in polar spaces', () => {
  it('goes the short way round the circle', () => {
    // Red sits near 29° and blue near 264°: the short way passes through magenta, not green.
    const [, , hue] = mixCoords(['#ff0000', '#0000ff'], [1, 1], 'oklch');
    const red = converter('oklch')('#ff0000')?.h ?? 0;
    const blue = converter('oklch')('#0000ff')?.h ?? 0;
    expect(hue).toBeCloseTo((((red + blue - 360) / 2) % 360) + 360, 6);
  });

  it('a gray takes no part in the hue', () => {
    const [, , hue] = mixCoords(['#808080', '#ff0000'], [3, 1], 'lch');
    expect(hue).toBeCloseTo(converter('lch')('#ff0000')?.h ?? 0, 6);
    const [, chroma, grayHue] = mixCoords(['#000000', '#ffffff'], [1, 1], 'oklch');
    expect(grayHue).toBe(0);
    expect(chroma).toBeLessThan(1e-3);
  });
});

describe('gamut', () => {
  it('brings a mix outside sRGB back inside and says so', () => {
    // Bright green and magenta in LCH: the mean chroma at that hue does not fit in sRGB.
    const mixed = mixColors(two('#00ff00', '#ff00ff', 1, 1, 'lch'));
    expect(mixed.mapped).toBe(true);
    expect(mixed.hex).toMatch(/^#[0-9a-f]{6}$/);
    const readout = mixReadout(two('#00ff00', '#ff00ff', 1, 1, 'lch'));
    const notes = readout.sections.filter((section) => section.kind === 'note');
    expect(notes).toHaveLength(1);
  });

  it('never reports an ordinary mix as mapped', () => {
    expect(mixColors(two('#000000', '#ffffff', 1, 1, 'srgb')).mapped).toBe(false);
  });
});

describe('mixScale', () => {
  it('runs from the first color to the last in the chosen number of steps', () => {
    const scale = mixScale({ ...two('#000000', '#ffffff', 1, 1, 'srgb'), steps: 5 });
    expect(scale.map((color) => color.hex)).toEqual([
      '#000000',
      '#404040',
      '#808080',
      '#bfbfbf',
      '#ffffff',
    ]);
  });

  it('passes through every color in order', () => {
    const scale = mixScale({
      ...base,
      count: '3',
      color1: '#ff0000',
      color2: '#00ff00',
      color3: '#0000ff',
      steps: 3,
      space: 'srgb',
    });
    expect(scale.map((color) => color.hex)).toEqual(['#ff0000', '#00ff00', '#0000ff']);
  });

  it('keeps the step count in range', () => {
    expect(mixScale({ ...base, steps: 500 })).toHaveLength(21);
    expect(mixScale({ ...base, steps: Number.NaN })).toHaveLength(7);
  });
});

describe('colorMixCss', () => {
  it('writes two colors with percentages that add up to 100', () => {
    expect(colorMixCss(two('#ff0000', '#0000ff', 1, 3, 'oklab'))).toBe(
      'color-mix(in oklab, #ff0000 25%, #0000ff 75%)',
    );
    expect(colorMixCss(two('#ff0000', '#0000ff', 1, 2, 'linear'))).toBe(
      'color-mix(in srgb-linear, #ff0000 33.33%, #0000ff 66.67%)',
    );
  });

  it('nests more colors in rectangular spaces and leaves polar ones out', () => {
    const options: Options = {
      ...base,
      count: '3',
      color1: '#ff0000',
      color2: '#00ff00',
      color3: '#0000ff',
      weight1: 1,
      weight2: 1,
      weight3: 1,
      space: 'srgb',
    };
    expect(colorMixCss(options)).toBe(
      'color-mix(in srgb, color-mix(in srgb, #ff0000 50%, #00ff00 50%) 66.67%, #0000ff 33.33%)',
    );
    expect(colorMixCss({ ...options, space: 'oklch' })).toBeNull();
  });
});

describe('errors', () => {
  it('refuses a mix with nothing in it', () => {
    expect(() => mixColors(two('#ff0000', '#0000ff', 0, 0, 'oklab'))).toThrow(ToolError);
    expect(() => mixColors(two('#ff0000', '#0000ff', 0, Number.NaN, 'oklab'))).toThrow(s.noWeight);
  });
});

describe('mixReadout', () => {
  it('leads with the mixed HEX and lists the scale', () => {
    const readout = mixReadout(two('#ff0000', '#0000ff', 50, 50, 'srgb'));
    expect(readout.summary?.text).toBe(s.mixedSummary('#800080'));
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toHaveLength(7);
  });
});

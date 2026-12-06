import { describe, expect, it } from 'vitest';
import { contrastRatio, parseCssColor, toOklchParts } from '@/engines/css-color';
import {
  buildPalette,
  buildScale,
  harmonyColors,
  HUE_TURNS,
  slugName,
  toCss,
  toJson,
  toTailwind,
} from './logic';
import type { Options } from './options';

const base: Options = { base: '#0b7c78', harmony: 'triadic', scales: true, name: 'brand' };

const hueOf = (hex: string) => toOklchParts(parseCssColor(hex)).h;
const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

describe('harmonies', () => {
  it('keeps the base color exactly as the first color', () => {
    for (const harmony of Object.keys(HUE_TURNS) as (keyof typeof HUE_TURNS)[]) {
      const palette = buildPalette({ ...base, harmony });
      expect(palette.colors[0]!.hex).toBe('#0b7c78');
      expect(palette.colors).toHaveLength(HUE_TURNS[harmony].length);
    }
  });

  it('turns the hue by the harmony’s angles on the OKLCH wheel', () => {
    // A mid-lightness color with little chroma stays inside sRGB at every hue,
    // so its turned hues are exact.
    const muted = parseCssColor('oklch(65% 0.06 40)');
    const colors = harmonyColors(muted, 'square').map((color) => toOklchParts(color).h);
    expect(hueGap(colors[1]!, 130)).toBeLessThan(1);
    expect(hueGap(colors[2]!, 220)).toBeLessThan(1);
    expect(hueGap(colors[3]!, 310)).toBeLessThan(1);
  });

  it('gives the complement of red on the opposite side of the wheel', () => {
    const palette = buildPalette({ ...base, base: '#ff0000', harmony: 'complementary' });
    expect(hueGap(hueOf(palette.colors[1]!.hex), hueOf('#ff0000') + 180)).toBeLessThan(3);
  });

  it('builds a monochromatic palette from dark to light, containing the base', () => {
    const palette = buildPalette({ ...base, harmony: 'monochromatic', scales: false });
    const hexes = palette.colors.map((color) => color.hex);
    expect(hexes).toContain('#0b7c78');
    const lightness = hexes.map((hex) => toOklchParts(parseCssColor(hex)).l);
    expect([...lightness].sort((a, b) => a - b)).toEqual(lightness);
    expect(palette.grey).toBe(false);
  });

  it('flags a grey base for hue harmonies only', () => {
    expect(buildPalette({ ...base, base: '#808080' }).grey).toBe(true);
    expect(buildPalette({ ...base, base: '#808080', harmony: 'monochromatic' }).grey).toBe(false);
  });

  it('refuses a base that is not a color', () => {
    expect(() => buildPalette({ ...base, base: '' })).toThrow('Enter a color.');
  });
});

describe('buildScale', () => {
  it('has eleven steps from light to dark with the color itself at its nearest step', () => {
    const scale = buildScale(parseCssColor('#0b7c78'));
    expect(scale.map((step) => step.step)).toEqual([
      50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950,
    ]);
    expect(scale.filter((step) => step.exact)).toHaveLength(1);
    expect(scale.find((step) => step.exact)!.hex).toBe('#0b7c78');
    const lightness = scale.map((step) => toOklchParts(parseCssColor(step.hex)).l);
    for (let index = 1; index < lightness.length; index += 1) {
      expect(lightness[index]!).toBeLessThan(lightness[index - 1]!);
    }
  });

  it('copes with black and white', () => {
    const black = buildScale({ r: 0, g: 0, b: 0 });
    expect(black.at(-1)!.hex).toBe('#000000');
    const white = buildScale({ r: 1, g: 1, b: 1 });
    expect(white[0]!.hex).toBe('#ffffff');
  });

  it('labels each swatch with black or white text that passes AA', () => {
    for (const step of buildScale(parseCssColor('#7c3aed'))) {
      const ratio = contrastRatio(parseCssColor(step.hex), parseCssColor(step.text));
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('slugName', () => {
  it('makes a CSS-safe name from anything', () => {
    expect(slugName('Brand')).toBe('brand');
    expect(slugName('  Café Crème ')).toBe('cafe-creme');
    expect(slugName('2024 palette')).toBe('color-2024-palette');
    expect(slugName('🎨🎨')).toBe('color');
    expect(slugName('')).toBe('color');
    expect(slugName('a'.repeat(100))).toHaveLength(32);
    expect(slugName('__proto__')).toBe('proto');
  });
});

describe('exports', () => {
  const palette = buildPalette({ ...base, harmony: 'complementary' });

  it('writes CSS variables for every color and step', () => {
    const css = toCss(palette);
    expect(css.startsWith(':root {\n  --brand-1: #0b7c78;\n')).toBe(true);
    expect(css.match(/--brand-\d+(-\d+)?:/g)).toHaveLength(2 * 12);
    expect(css.endsWith('}\n')).toBe(true);
  });

  it('writes a Tailwind v4 theme block', () => {
    const tailwind = toTailwind(palette);
    expect(tailwind).toContain('@theme {\n  --color-brand-1: #0b7c78;');
    expect(tailwind).toContain('--color-brand-2-950:');
  });

  it('writes JSON with DEFAULT and steps, or flat without scales', () => {
    const json = JSON.parse(toJson(palette)) as Record<string, Record<string, string>>;
    expect(json['brand-1']!.DEFAULT).toBe('#0b7c78');
    expect(Object.keys(json['brand-2']!)).toHaveLength(12);
    const flat = JSON.parse(toJson(buildPalette({ ...base, scales: false }))) as Record<
      string,
      string
    >;
    expect(flat).toEqual({
      'brand-1': '#0b7c78',
      'brand-2': expect.stringMatching(/^#[0-9a-f]{6}$/),
      'brand-3': expect.stringMatching(/^#[0-9a-f]{6}$/),
    });
  });
});

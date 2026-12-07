import { describe, expect, it } from 'vitest';
import { contrastRatio, parseCssColor, toOklchParts } from '@/engines/css-color';
import { defaultValues } from '@/lib/fields';
import { isToolError } from '@/lib/errors';
import {
  buildDarkPalette,
  darkPaletteFor,
  formatRatio,
  matchContrast,
  MAX_TOKENS,
  parseTokens,
  toCss,
  toCssAttribute,
  toJson,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base: Options = defaultValues(fields);

function errorOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (isToolError(error)) return error.message;
    throw error;
  }
  throw new Error('expected a ToolError');
}

const ratioOf = (a: string, b: string) => contrastRatio(parseCssColor(a), parseCssColor(b));

describe('parseTokens', () => {
  it('reads name: color lines, custom properties and = signs', () => {
    expect(
      parseTokens(
        ':root {\n  --bg: #fff;\n\n  /* note */\n  text = rgb(0 0 0);\n  ink_2: oklch(50% 0.1 30)\n}',
      ),
    ).toEqual([
      { name: 'bg', color: '#fff', line: 2 },
      { name: 'text', color: 'rgb(0 0 0)', line: 5 },
      { name: 'ink_2', color: 'oklch(50% 0.1 30)', line: 6 },
    ]);
  });

  it('refuses malformed lines in words that name the line', () => {
    expect(errorOf(() => parseTokens('#ffffff'))).toBe(s.noSeparator(1));
    expect(errorOf(() => parseTokens('a: red\n9lives: blue'))).toBe(s.badName(2, '9lives'));
    expect(errorOf(() => parseTokens('ünïcode: red'))).toBe(s.badName(1, 'ünïcode'));
    expect(errorOf(() => parseTokens('a: red\na: blue'))).toBe(s.duplicate('a'));
    expect(errorOf(() => parseTokens('a:'))).toBe(s.noColor(1, 'a'));
    expect(errorOf(() => parseTokens('  \n\n'))).toBe(s.empty);
    const many = Array.from({ length: MAX_TOKENS + 1 }, (_, i) => `t${i}: red`).join('\n');
    expect(errorOf(() => parseTokens(many))).toBe(s.tooMany(MAX_TOKENS + 1, MAX_TOKENS));
  });
});

describe('matchContrast', () => {
  const dark = parseCssColor('#121417');

  it('reaches the target ratio from below and never falls short of it', () => {
    for (const target of [1.05, 1.5, 3, 4.5, 7, 12]) {
      const { color, capped } = matchContrast(dark, target, true, 0.1, 200);
      expect(capped).toBe(false);
      const ratio = contrastRatio(color, dark);
      expect(ratio).toBeGreaterThanOrEqual(target);
      expect(ratio - target).toBeLessThan(0.15);
    }
  });

  it('caps a ratio the background cannot reach', () => {
    const { color, capped } = matchContrast(dark, 21, true, 0, 0);
    expect(capped).toBe(true);
    expect(contrastRatio(color, dark)).toBeCloseTo(contrastRatio({ r: 1, g: 1, b: 1 }, dark), 6);
  });

  it('can go darker than the background too', () => {
    const grey = parseCssColor('#444444');
    const { color } = matchContrast(grey, 2, false, 0, 0);
    expect(contrastRatio(color, grey)).toBeGreaterThanOrEqual(2);
    expect(color.r).toBeLessThan(grey.r);
  });
});

describe('buildDarkPalette', () => {
  it('builds once for the three parts of a render, again when an option changes', () => {
    const first = darkPaletteFor({ ...base });
    expect(darkPaletteFor({ ...base })).toBe(first);
    expect(darkPaletteFor({ ...base })).toEqual(buildDarkPalette(base));
    const calmer = darkPaletteFor({ ...base, chroma: 50 });
    expect(calmer).not.toBe(first);
    expect(calmer).toEqual(buildDarkPalette({ ...base, chroma: 50 }));
    expect(() => darkPaletteFor({ ...base, palette: 'x' })).toThrow();
    expect(darkPaletteFor({ ...base, chroma: 50 })).toBe(calmer);
  });

  it('keeps every token’s contrast with the page for the sample', () => {
    const palette = buildDarkPalette(base);
    expect(palette.backgroundName).toBe('background');
    expect(palette.lightBackground).toBe('#ffffff');
    expect(palette.darkBackground).toBe('#121417');
    for (const token of palette.tokens) {
      if (token.isBackground) {
        expect(token.dark).toBe('#121417');
        continue;
      }
      expect(token.capped).toBe(false);
      expect(token.darkRatio).toBeGreaterThanOrEqual(token.lightRatio);
      expect(token.darkRatio - token.lightRatio).toBeLessThan(0.2);
      // The real hex values agree with the reported ratios.
      expect(ratioOf(token.dark, '#121417')).toBeCloseTo(token.darkRatio, 9);
      expect(ratioOf(token.light, '#ffffff')).toBeCloseTo(token.lightRatio, 9);
    }
  });

  it('turns dark text light and keeps a faint surface faint', () => {
    const palette = buildDarkPalette(base);
    const text = palette.tokens.find((t) => t.name === 'text')!;
    const surface = palette.tokens.find((t) => t.name === 'surface')!;
    expect(toOklchParts(parseCssColor(text.dark)).l).toBeGreaterThan(0.85);
    expect(surface.darkRatio).toBeLessThan(1.2);
  });

  it('keeps the hue of a saturated color', () => {
    const palette = buildDarkPalette({ ...base, chroma: 100 });
    const danger = palette.tokens.find((t) => t.name === 'danger')!;
    const before = toOklchParts(parseCssColor(danger.light)).h;
    const after = toOklchParts(parseCssColor(danger.dark)).h;
    expect(Math.abs(before - after)).toBeLessThan(6);
  });

  it('lowers chroma when asked to', () => {
    const full = buildDarkPalette({ ...base, chroma: 100 });
    const calm = buildDarkPalette({ ...base, chroma: 40 });
    const c = (p: typeof full) =>
      toOklchParts(parseCssColor(p.tokens.find((t) => t.name === 'primary')!.dark)).c;
    expect(c(calm)).toBeLessThan(c(full));
  });

  it('maps a color lighter than the page to one darker than the dark page', () => {
    const palette = buildDarkPalette({
      ...base,
      palette: 'page: #eeeeee\nglow: #ffffff\ntext: #222222',
      backgroundToken: 'page',
    });
    const glow = palette.tokens.find((t) => t.name === 'glow')!;
    expect(ratioOf(glow.dark, '#000000')).toBeLessThan(ratioOf('#121417', '#000000'));
  });

  it('uses the lightest color when no background is named', () => {
    const palette = buildDarkPalette({
      ...base,
      palette: 'text: #111\npaper: #fafafa\nline: #ddd',
      backgroundToken: '',
    });
    expect(palette.backgroundName).toBe('paper');
  });

  it('lists ratios a very light dark background cannot reach', () => {
    const palette = buildDarkPalette({ ...base, darkBackground: '#808080' });
    expect(palette.tokens.find((t) => t.name === 'text')!.capped).toBe(true);
  });

  it('paints translucent tokens on the light page', () => {
    const palette = buildDarkPalette({
      ...base,
      palette: 'background: #ffffff\nveil: rgb(0 0 0 / 0.5)',
    });
    const veil = palette.tokens.find((t) => t.name === 'veil')!;
    expect(veil.translucent).toBe(true);
    expect(veil.light).toBe('#808080');
  });

  it('explains every failure', () => {
    expect(errorOf(() => buildDarkPalette({ ...base, backgroundToken: 'page' }))).toBe(
      s.noBackground('page'),
    );
    expect(errorOf(() => buildDarkPalette({ ...base, darkBackground: '#ffffff' }))).toBe(
      s.darkNotDarker,
    );
    expect(
      errorOf(() => buildDarkPalette({ ...base, palette: 'background: #fff\nx: nope' })),
    ).toMatch(/^Line 2 \(x\): /);
  });

  it('handles the largest palette quickly', () => {
    const lines = ['background: #ffffff'];
    for (let i = 1; i < MAX_TOKENS; i += 1)
      lines.push(`t${i}: oklch(${(i * 1.5) % 100}% 0.15 ${i * 6})`);
    const started = Date.now();
    const palette = buildDarkPalette({ ...base, palette: lines.join('\n') });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(palette.tokens).toHaveLength(MAX_TOKENS);
  });

  it('supports extended named colors and CSS Color 4 syntax when the fallback parser is supplied', () => {
    const palette = buildDarkPalette(
      { ...base, palette: 'background: #ffffff\nbrand: rebeccapurple\naccent: coral' },
      parseCssColor,
    );
    expect(palette.tokens.find((t) => t.name === 'brand')!.light).toBe('#663399');
    expect(palette.tokens.find((t) => t.name === 'accent')!.light).toBe('#ff7f50');
  });
});

describe('exports', () => {
  const palette = buildDarkPalette({
    ...base,
    palette: 'background: #ffffff\n__proto__: #000000',
  });

  it('writes CSS for the system setting', () => {
    const css = toCss(palette);
    expect(css.startsWith(':root {\n  color-scheme: light dark;\n  --background: #ffffff;\n')).toBe(
      true,
    );
    expect(css).toContain(
      '@media (prefers-color-scheme: dark) {\n  :root {\n    --background: #121417;',
    );
  });

  it('writes CSS for a data-theme switch', () => {
    expect(toCssAttribute(palette)).toContain(
      ":root[data-theme='dark'] {\n  color-scheme: dark;\n  --background: #121417;",
    );
  });

  it('writes JSON with hostile names kept as plain keys', () => {
    const json = JSON.parse(toJson(palette)) as Record<string, Record<string, string>>;
    expect(Object.keys(json.light!)).toEqual(['background', '__proto__']);
    expect(json.light!['__proto__']).toBe('#000000');
    expect(Object.getPrototypeOf(json.dark)).toBe(Object.prototype);
  });

  it('cuts ratios rather than rounding them', () => {
    expect(formatRatio(4.499)).toBe('4.49');
  });
});

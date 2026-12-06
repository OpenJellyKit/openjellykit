import {
  composite,
  contrastRatio,
  fromOklch,
  parseCssColor,
  readableOn,
  relativeLuminance,
  toHex,
  toOklchParts,
  type Srgb,
} from '@/engines/css-color';
import { isToolError, ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export const MAX_TOKENS = 60;
const NAME = /^[A-Za-z_][A-Za-z0-9_-]*$/;

export type Token = {
  name: string;
  /** The light color as painted on the light background. */
  light: Srgb;
  translucent: boolean;
};

/**
 * Reads `name: color` lines. A leading `--`, a trailing `;` and `=` in place
 * of `:` are accepted, so a block of CSS custom properties pastes as it is.
 * Blank lines and comments are skipped.
 */
export function parseTokens(text: string): { name: string; color: string; line: number }[] {
  const out: { name: string; color: string; line: number }[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = (lines[i] ?? '').trim().replace(/;\s*$/, '').trim();
    if (!line || line.startsWith('/*') || line.startsWith('//') || line === '}') continue;
    if (line.endsWith('{')) continue; // an opening such as `:root {`
    const at = line.search(/[:=]/);
    if (at <= 0) throw new ToolError(s.noSeparator(i + 1));
    const name = line.slice(0, at).trim().replace(/^--/, '');
    const color = line.slice(at + 1).trim();
    if (!NAME.test(name)) throw new ToolError(s.badName(i + 1, name));
    if (seen.has(name)) throw new ToolError(s.duplicate(name));
    if (!color) throw new ToolError(s.noColor(i + 1, name));
    seen.add(name);
    out.push({ name, color, line: i + 1 });
  }
  if (!out.length) throw new ToolError(s.empty);
  if (out.length > MAX_TOKENS) throw new ToolError(s.tooMany(out.length, MAX_TOKENS));
  return out;
}

const WHITE: Srgb = { r: 1, g: 1, b: 1 };

function readColor(text: string, name: string, line: number) {
  try {
    return parseCssColor(text);
  } catch (error) {
    if (isToolError(error)) throw new ToolError(s.inToken(line, name, error.message));
    throw error;
  }
}

const hexRound = (c: Srgb): Srgb => ({
  r: Math.round(c.r * 255) / 255,
  g: Math.round(c.g * 255) / 255,
  b: Math.round(c.b * 255) / 255,
});

/**
 * The 8-bit color of hue `h` and chroma `c` whose contrast with `against`
 * first reaches `target`, on the lighter side of `against`
 * when `lighter`, else on the darker side. Contrast grows steadily with OKLCH
 * lightness away from the other color, so bisection finds it. Returns the
 * extreme with `capped` when even that falls short.
 */
export function matchContrast(
  against: Srgb,
  target: number,
  lighter: boolean,
  c: number,
  h: number,
): { color: Srgb; capped: boolean } {
  const at = (l: number) => fromOklch(l, c, h);
  const end = lighter ? 1 : 0;
  const extreme = hexRound(at(end));
  if (contrastRatio(extreme, against) < target) return { color: extreme, capped: true };
  let near = toOklchParts(against).l;
  let far: number = end;
  for (let step = 0; step < 40; step += 1) {
    const middle = (near + far) / 2;
    if (contrastRatio(at(middle), against) >= target) far = middle;
    else near = middle;
  }
  // Rounding to 8-bit hex can land just short; step on until it really reaches
  // the target, so a token never drops below the level it had.
  let lightness = far;
  let color = hexRound(at(lightness));
  while (contrastRatio(color, against) < target && lightness !== end) {
    lightness = lighter ? Math.min(1, lightness + 0.001) : Math.max(0, lightness - 0.001);
    color = hexRound(at(lightness));
  }
  return { color, capped: false };
}

export type Mapped = {
  name: string;
  light: string;
  dark: string;
  lightRatio: number;
  darkRatio: number;
  /** True when the dark color could not reach the light ratio. */
  capped: boolean;
  isBackground: boolean;
  translucent: boolean;
};

export type DarkPalette = {
  lightBackground: string;
  darkBackground: string;
  backgroundName: string;
  tokens: Mapped[];
};

export function buildDarkPalette(options: Options): DarkPalette {
  const entries = parseTokens(options.palette);
  const wanted = options.backgroundToken.trim().replace(/^--/, '');
  const rawColors = entries.map((entry) => ({
    ...entry,
    raw: readColor(entry.color, entry.name, entry.line),
  }));
  let backgroundEntry = wanted ? rawColors.find((entry) => entry.name === wanted) : undefined;
  if (wanted && !backgroundEntry) throw new ToolError(s.noBackground(wanted));
  if (!backgroundEntry) {
    // No name given: the lightest color is the page.
    backgroundEntry = rawColors.reduce((best, entry) =>
      relativeLuminance(composite(entry.raw, WHITE)) > relativeLuminance(composite(best.raw, WHITE))
        ? entry
        : best,
    );
  }
  const lightBg = composite(backgroundEntry.raw, WHITE);
  const darkBg = parseCssColor(options.darkBackground);
  if (relativeLuminance(darkBg) >= relativeLuminance(lightBg)) {
    throw new ToolError(s.darkNotDarker);
  }
  const keep = Math.min(1, Math.max(0, options.chroma / 100));

  const tokens: Mapped[] = rawColors.map((entry) => {
    const isBackground = entry === backgroundEntry;
    const light = isBackground ? lightBg : composite(entry.raw, lightBg);
    const lightRatio = contrastRatio(light, lightBg);
    const translucent = entry.raw.alpha < 1;
    if (isBackground) {
      return {
        name: entry.name,
        light: toHex(light),
        dark: toHex(darkBg),
        lightRatio: 1,
        darkRatio: 1,
        capped: false,
        isBackground,
        translucent,
      };
    }
    // Darker than the light page becomes lighter than the dark page, and the reverse.
    const lighter = relativeLuminance(light) <= relativeLuminance(lightBg);
    const { c, h } = toOklchParts(light);
    const { color, capped } = matchContrast(darkBg, lightRatio, lighter, c * keep, h);
    return {
      name: entry.name,
      light: toHex(light),
      dark: toHex(color),
      lightRatio,
      darkRatio: contrastRatio(color, darkBg),
      capped,
      isBackground,
      translucent,
    };
  });

  return {
    lightBackground: toHex(lightBg),
    darkBackground: toHex(darkBg),
    backgroundName: backgroundEntry.name,
    tokens,
  };
}

let last: { key: string; palette: DarkPalette } | undefined;

/**
 * buildDarkPalette, remembering the last result. The page asks for it three
 * times a render (preview, code, notes), and 60 saturated tokens take tens of
 * milliseconds each time, which made typing lag.
 */
export function darkPaletteFor(options: Options): DarkPalette {
  const key = JSON.stringify([
    options.palette,
    options.backgroundToken,
    options.darkBackground,
    options.chroma,
  ]);
  if (last?.key !== key) last = { key, palette: buildDarkPalette(options) };
  return last.palette;
}

/** Cuts a ratio to two decimals, as WCAG allows no rounding up. */
export function formatRatio(ratio: number): string {
  return (Math.floor(ratio * 100 + 1e-9) / 100).toFixed(2);
}

/** Black or white, whichever reads on the given hex. */
export function inkOn(hex: string): string {
  return readableOn(parseCssColor(hex));
}

const declarations = (palette: DarkPalette, key: 'light' | 'dark', indent: string) =>
  palette.tokens.map((t) => code`${indent}--${t.name}: ${t[key]};`).join('\n');

/** Custom properties for both themes, the dark one chosen by the system setting. */
export function toCss(palette: DarkPalette): string {
  return [
    code`:root {\n  color-scheme: light dark;\n${declarations(palette, 'light', '  ')}\n}`,
    code`@media (prefers-color-scheme: dark) {\n  :root {\n${declarations(palette, 'dark', '    ')}\n  }\n}`,
  ].join('\n\n');
}

/** Custom properties for both themes, the dark one chosen by a data-theme attribute. */
export function toCssAttribute(palette: DarkPalette): string {
  return [
    code`:root {\n${declarations(palette, 'light', '  ')}\n}`,
    code`:root[data-theme='dark'] {\n  color-scheme: dark;\n${declarations(palette, 'dark', '  ')}\n}`,
  ].join('\n\n');
}

/** Both themes as design tokens. */
export function toJson(palette: DarkPalette): string {
  const pick = (key: 'light' | 'dark') =>
    Object.fromEntries(palette.tokens.map((t) => [t.name, t[key]]));
  return JSON.stringify({ light: pick('light'), dark: pick('dark') }, null, 2);
}

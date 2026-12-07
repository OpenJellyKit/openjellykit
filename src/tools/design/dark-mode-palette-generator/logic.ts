import {
  colorStrings,
  composite,
  couldBeExtendedCssColor,
  fromOklchUnit,
  parseBasicCssColor,
  parseHexColor,
  parseOklchCssColor,
  readableOn,
  relativeLuminance,
  toHex,
  toOklchParts,
  type Srgb,
  type Srgba,
} from '@/engines/css-color';
import { isToolError, ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type ColorParser = (input: string) => Srgba;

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

function parseColorSync(text: string, fallbackParser?: ColorParser): Srgba {
  const basic = parseBasicCssColor(text) ?? parseOklchCssColor(text);
  if (basic) return basic;
  if (fallbackParser) return fallbackParser(text);
  throw new ToolError(colorStrings.notAColor(text.trim()), { detail: colorStrings.examples });
}

function colorNeedsFullParser(text: string): boolean {
  try {
    const basic = parseBasicCssColor(text) ?? parseOklchCssColor(text);
    return basic === null && couldBeExtendedCssColor(text);
  } catch {
    return false;
  }
}

/**
 * True when any color in `options` needs the lazily loaded full CSS color parser
 * (extended named colors such as `rebeccapurple`, or CSS Color 4 functions beyond `oklch`).
 */
export function paletteNeedsFullParser(options: Options): boolean {
  if (colorNeedsFullParser(options.darkBackground)) return true;
  try {
    const entries = parseTokens(options.palette);
    return entries.some((entry) => colorNeedsFullParser(entry.color));
  } catch {
    return false;
  }
}

function readColor(text: string, name: string, line: number, fallbackParser?: ColorParser): Srgba {
  try {
    return parseColorSync(text, fallbackParser);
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

function ratioFromLuminance(a: number, b: number): number {
  return a >= b ? (a + 0.05) / (b + 0.05) : (b + 0.05) / (a + 0.05);
}

const CONTRAST_STEPS = 16;

function matchContrastFast(
  againstLum: number,
  againstL: number,
  target: number,
  lighter: boolean,
  c: number,
  h: number,
): { color: Srgb; ratio: number; capped: boolean } {
  const H = Number.isFinite(h) ? ((h % 360) + 360) % 360 : 0;
  const rad = (H * Math.PI) / 180;
  const cosH = Math.cos(rad);
  const sinH = Math.sin(rad);
  const at = (l: number) => fromOklchUnit(l, c, cosH, sinH);
  const ratioOf = (color: Srgb) => ratioFromLuminance(relativeLuminance(color), againstLum);

  const end = lighter ? 1 : 0;
  const extreme = hexRound(at(end));
  const extremeRatio = ratioOf(extreme);
  if (extremeRatio < target) return { color: extreme, ratio: extremeRatio, capped: true };

  let near = againstL;
  let far: number = end;
  for (let step = 0; step < CONTRAST_STEPS; step += 1) {
    const middle = (near + far) * 0.5;
    if (ratioOf(at(middle)) >= target) far = middle;
    else near = middle;
  }

  // Rounding to 8-bit hex can land just short; bracket exponentially toward `end`
  // and refine to 0.001 precision so a token never drops below the target ratio.
  let color = hexRound(at(far));
  let ratio = ratioOf(color);
  if (ratio < target && far !== end) {
    let step = 0.001;
    let lo = far;
    let hi = far;
    let hiColor = color;
    let hiRatio = ratio;
    while (hiRatio < target && hi !== end) {
      lo = hi;
      hi = lighter ? Math.min(1, far + step) : Math.max(0, far - step);
      hiColor = hexRound(at(hi));
      hiRatio = ratioOf(hiColor);
      step *= 2;
    }
    if (Math.abs(hi - lo) > 0.001) {
      for (let i = 0; i < 10 && Math.abs(hi - lo) > 0.001; i += 1) {
        const mid = (lo + hi) * 0.5;
        const midColor = hexRound(at(mid));
        const midRatio = ratioOf(midColor);
        if (midRatio >= target) {
          hi = mid;
          hiColor = midColor;
          hiRatio = midRatio;
        } else {
          lo = mid;
        }
      }
    }
    color = hiColor;
    ratio = hiRatio;
  }
  return { color, ratio, capped: false };
}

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
  const { color, capped } = matchContrastFast(
    relativeLuminance(against),
    toOklchParts(against).l,
    target,
    lighter,
    c,
    h,
  );
  return { color, capped };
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

export function buildDarkPalette(options: Options, fallbackParser?: ColorParser): DarkPalette {
  const entries = parseTokens(options.palette);
  const wanted = options.backgroundToken.trim().replace(/^--/, '');
  const rawColors = entries.map((entry) => ({
    ...entry,
    raw: readColor(entry.color, entry.name, entry.line, fallbackParser),
  }));
  let backgroundEntry = wanted ? rawColors.find((entry) => entry.name === wanted) : undefined;
  if (wanted && !backgroundEntry) throw new ToolError(s.noBackground(wanted));
  if (!backgroundEntry) {
    // No name given: the lightest color is the page.
    let best = rawColors[0]!;
    let bestLum = relativeLuminance(composite(best.raw, WHITE));
    for (let i = 1; i < rawColors.length; i += 1) {
      const entry = rawColors[i]!;
      const lum = relativeLuminance(composite(entry.raw, WHITE));
      if (lum > bestLum) {
        best = entry;
        bestLum = lum;
      }
    }
    backgroundEntry = best;
  }
  const lightBg = composite(backgroundEntry.raw, WHITE);
  const lightBgLum = relativeLuminance(lightBg);
  const darkBg = parseColorSync(options.darkBackground, fallbackParser);
  const darkBgLum = relativeLuminance(darkBg);
  if (darkBgLum >= lightBgLum) {
    throw new ToolError(s.darkNotDarker);
  }
  const darkBgL = toOklchParts(darkBg).l;
  const keep = Math.min(1, Math.max(0, options.chroma / 100));
  const lightBgHex = toHex(lightBg);
  const darkBgHex = toHex(darkBg);

  const tokens: Mapped[] = rawColors.map((entry) => {
    const isBackground = entry === backgroundEntry;
    const translucent = entry.raw.alpha < 1;
    if (isBackground) {
      return {
        name: entry.name,
        light: lightBgHex,
        dark: darkBgHex,
        lightRatio: 1,
        darkRatio: 1,
        capped: false,
        isBackground,
        translucent,
      };
    }
    const light = composite(entry.raw, lightBg);
    const lightLum = relativeLuminance(light);
    const lightRatio = ratioFromLuminance(lightLum, lightBgLum);
    // Darker than the light page becomes lighter than the dark page, and the reverse.
    const lighter = lightLum <= lightBgLum;
    const { c, h } = toOklchParts(light);
    const { color, ratio, capped } = matchContrastFast(
      darkBgLum,
      darkBgL,
      lightRatio,
      lighter,
      c * keep,
      h,
    );
    return {
      name: entry.name,
      light: toHex(light),
      dark: toHex(color),
      lightRatio,
      darkRatio: ratio,
      capped,
      isBackground,
      translucent,
    };
  });

  return {
    lightBackground: lightBgHex,
    darkBackground: darkBgHex,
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
export function darkPaletteFor(options: Options, fallbackParser?: ColorParser): DarkPalette {
  const key = JSON.stringify([
    options.palette,
    options.backgroundToken,
    options.darkBackground,
    options.chroma,
    Boolean(fallbackParser),
  ]);
  if (last?.key !== key) last = { key, palette: buildDarkPalette(options, fallbackParser) };
  return last.palette;
}

/** Cuts a ratio to two decimals, as WCAG allows no rounding up. */
export function formatRatio(ratio: number): string {
  return (Math.floor(ratio * 100 + 1e-9) / 100).toFixed(2);
}

/** Black or white, whichever reads on the given hex. */
export function inkOn(hex: string): string {
  return readableOn(parseHexColor(hex));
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

import {
  colorStrings,
  composite,
  contrastRatio,
  couldBeExtendedCssColor,
  fromOklchUnit,
  parseBasicCssColor,
  parseOklchCssColor,
  relativeLuminance,
  toHex,
  toOklchParts,
  type Srgb,
  type Srgba,
} from '@/engines/css-color';
import { isToolError, ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, Tone } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type ColorParser = (input: string) => Srgba;

const WHITE: Srgb = { r: 1, g: 1, b: 1 };

/** The WCAG 2 thresholds: SC 1.4.3 (AA), 1.4.6 (AAA) and 1.4.11 (non-text). */
export const LEVELS = {
  normalAa: 4.5,
  normalAaa: 7,
  largeAa: 3,
  largeAaa: 4.5,
  ui: 3,
} as const;

/**
 * Cuts a ratio to two decimals. WCAG does not allow rounding up, so a ratio of
 * 4.499 must not be shown as 4.50 next to a failing grade.
 */
export function formatRatio(ratio: number): string {
  return (Math.floor(ratio * 100 + 1e-9) / 100).toFixed(2);
}

function colorNeedsFullParser(input: string): boolean {
  if (!input.trim()) return false;
  try {
    const basic = parseBasicCssColor(input) ?? parseOklchCssColor(input);
    return basic === null && couldBeExtendedCssColor(input);
  } catch {
    return false;
  }
}

/**
 * True when either input needs the lazily loaded full CSS color parser
 * (extended named colors such as `rebeccapurple`, or CSS Color 4 functions beyond `oklch`).
 */
export function inputsNeedFullParser(inputs: Inputs): boolean {
  return colorNeedsFullParser(inputs.text) || colorNeedsFullParser(inputs.background);
}

function read(
  input: string,
  empty: string,
  wrap: (message: string) => string,
  fallbackParser?: ColorParser,
): Srgba {
  if (!input.trim()) throw new ToolError(empty);
  try {
    const basic = parseBasicCssColor(input) ?? parseOklchCssColor(input);
    if (basic) return basic;
    if (fallbackParser) return fallbackParser(input);
    throw new ToolError(colorStrings.notAColor(input.trim()), { detail: colorStrings.examples });
  } catch (error) {
    if (isToolError(error)) throw new ToolError(wrap(error.message), { detail: error.detail });
    throw error;
  }
}

export type Pair = {
  /** The text as painted on the background. */
  text: Srgb;
  /** The background as painted on a white page. */
  background: Srgb;
  ratio: number;
  textAlpha: number;
  backgroundAlpha: number;
};

export function measure(inputs: Inputs, fallbackParser?: ColorParser): Pair {
  const rawText = read(inputs.text, s.enterText, s.inText, fallbackParser);
  const rawBackground = read(inputs.background, s.enterBackground, s.inBackground, fallbackParser);
  const background = composite(rawBackground, WHITE);
  const text = composite(rawText, background);
  return {
    text,
    background,
    ratio: contrastRatio(text, background),
    textAlpha: rawText.alpha,
    backgroundAlpha: rawBackground.alpha,
  };
}

function ratioFromLuminance(a: number, b: number): number {
  return a >= b ? (a + 0.05) / (b + 0.05) : (b + 0.05) / (a + 0.05);
}

const CONTRAST_STEPS = 16;

/**
 * The color nearest to `start` in OKLCH lightness, keeping its hue and as much
 * chroma as sRGB allows, whose contrast with `against` is at least `target`.
 * Returns null when neither black nor white of that hue gets there.
 */
export function nearestPassing(start: Srgb, against: Srgb, target: number): Srgb | null {
  const againstLum = relativeLuminance(against);
  if (ratioFromLuminance(relativeLuminance(start), againstLum) >= target) return start;
  const { l, c, h } = toOklchParts(start);
  const H = Number.isFinite(h) ? ((h % 360) + 360) % 360 : 0;
  const rad = (H * Math.PI) / 180;
  const cosH = Math.cos(rad);
  const sinH = Math.sin(rad);
  const at = (lightness: number) => fromOklchUnit(lightness, c, cosH, sinH);
  const ratioOf = (color: Srgb) => ratioFromLuminance(relativeLuminance(color), againstLum);

  let best: { color: Srgb; distance: number } | null = null;
  for (const end of [0, 1]) {
    if (ratioOf(at(end)) < target) continue;
    // Contrast grows steadily as lightness moves away from the other color, so
    // the first lightness that reaches the target is found by bisection.
    let near = l;
    let far = end;
    for (let step = 0; step < CONTRAST_STEPS; step += 1) {
      const middle = (near + far) * 0.5;
      if (ratioOf(at(middle)) >= target) far = middle;
      else near = middle;
    }
    // Rounding to 8-bit hex can land just short; bracket exponentially and refine.
    let lightness = far;
    let color = hexRound(at(lightness));
    let ratio = ratioOf(color);
    const lighter = end === 1;
    if (ratio < target && lightness !== end) {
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
      lightness = hi;
      color = hiColor;
      ratio = hiRatio;
    }
    if (ratio < target) continue;
    const distance = Math.abs(lightness - l);
    if (!best || distance < best.distance) best = { color, distance };
  }
  return best?.color ?? null;
}

function hexRound(color: Srgb): Srgb {
  return {
    r: Math.round(color.r * 255) / 255,
    g: Math.round(color.g * 255) / 255,
    b: Math.round(color.b * 255) / 255,
  };
}

function grade(ratio: number, needed: number): ReadoutRow {
  const pass = ratio >= needed;
  return {
    label: '',
    value: pass ? s.pass : s.fail,
    tone: pass ? 'ok' : 'danger',
    hint: s.needs(String(needed)),
  };
}

function verdict(ratio: number): { tone: Tone; text: string } {
  if (ratio >= LEVELS.normalAaa) return { tone: 'ok', text: s.verdictAaa };
  if (ratio >= LEVELS.normalAa) return { tone: 'ok', text: s.verdictAa };
  if (ratio >= LEVELS.largeAa) return { tone: 'warn', text: s.verdictLarge };
  return { tone: 'danger', text: s.verdictFail };
}

export function contrastReadout(inputs: Inputs, fallbackParser?: ColorParser): Readout {
  const pair = measure(inputs, fallbackParser);
  const { ratio } = pair;
  const shown = formatRatio(ratio);
  const v = verdict(ratio);

  const suggestion = (label: string, color: Srgb | null, against: Srgb): ReadoutRow =>
    color
      ? {
          label,
          value: toHex(color),
          mono: true,
          copy: true,
          hint: s.suggestionHint(formatRatio(contrastRatio(color, against))),
        }
      : { label, value: s.unreachable, tone: 'warn', hint: s.unreachableHint };

  const suggestions: ReadoutRow[] = [];
  for (const [level, target] of [
    ['AA', LEVELS.normalAa],
    ['AAA', LEVELS.normalAaa],
  ] as const) {
    if (ratio >= target) continue;
    suggestions.push(
      suggestion(
        s.textFor(level),
        nearestPassing(pair.text, pair.background, target),
        pair.background,
      ),
      suggestion(
        s.backgroundFor(level),
        nearestPassing(pair.background, pair.text, target),
        pair.text,
      ),
    );
  }

  return {
    summary: { tone: v.tone, text: s.summary(shown, v.text) },
    sections: [
      { kind: 'stats', stats: [{ label: s.ratio, value: s.ratioValue(shown), hint: v.text }] },
      {
        kind: 'rows',
        title: s.wcag,
        rows: [
          { ...grade(ratio, LEVELS.normalAa), label: s.normalAa },
          { ...grade(ratio, LEVELS.normalAaa), label: s.normalAaa },
          { ...grade(ratio, LEVELS.largeAa), label: s.largeAa },
          { ...grade(ratio, LEVELS.largeAaa), label: s.largeAaa },
          { ...grade(ratio, LEVELS.ui), label: s.ui },
        ],
      },
      suggestions.length
        ? { kind: 'rows', title: s.suggestions, rows: suggestions }
        : { kind: 'note', tone: 'ok', text: s.allPass },
      ...(pair.textAlpha < 1
        ? [{ kind: 'note' as const, tone: 'info' as const, text: s.translucentText }]
        : []),
      ...(pair.backgroundAlpha < 1
        ? [{ kind: 'note' as const, tone: 'info' as const, text: s.translucentBackground }]
        : []),
      { kind: 'note', tone: 'neutral', text: s.largeNote },
    ],
  };
}

/** The two painted colors as hex, for the preview; null while either is invalid. */
export function previewColors(
  inputs: Inputs,
  fallbackParser?: ColorParser,
): { text: string; background: string } | null {
  try {
    const pair = measure(inputs, fallbackParser);
    return { text: toHex(pair.text), background: toHex(pair.background) };
  } catch {
    return null;
  }
}

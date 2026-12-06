import {
  composite,
  contrastRatio,
  fromOklch,
  parseCssColor,
  toHex,
  toOklchParts,
  type Srgb,
  type Srgba,
} from '@/engines/css-color';
import { isToolError, ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, Tone } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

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

function read(input: string, empty: string, wrap: (message: string) => string): Srgba {
  if (!input.trim()) throw new ToolError(empty);
  try {
    return parseCssColor(input);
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

export function measure(inputs: Inputs): Pair {
  const rawText = read(inputs.text, s.enterText, s.inText);
  const rawBackground = read(inputs.background, s.enterBackground, s.inBackground);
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

/**
 * The color nearest to `start` in OKLCH lightness, keeping its hue and as much
 * chroma as sRGB allows, whose contrast with `against` is at least `target`.
 * Returns null when neither black nor white of that hue gets there.
 */
export function nearestPassing(start: Srgb, against: Srgb, target: number): Srgb | null {
  if (contrastRatio(start, against) >= target) return start;
  const { l, c, h } = toOklchParts(start);
  let best: { color: Srgb; distance: number } | null = null;
  for (const end of [0, 1]) {
    const at = (lightness: number) => fromOklch(lightness, c, h);
    if (contrastRatio(at(end), against) < target) continue;
    // Contrast grows steadily as lightness moves away from the other color, so
    // the first lightness that reaches the target is found by bisection.
    let near = l;
    let far = end;
    for (let step = 0; step < 40; step += 1) {
      const middle = (near + far) / 2;
      if (contrastRatio(at(middle), against) >= target) far = middle;
      else near = middle;
    }
    // Rounding to 8-bit hex can land just short; walk on until it really passes.
    let lightness = far;
    let color = hexRound(at(lightness));
    const direction = end === 0 ? -1 : 1;
    while (contrastRatio(color, against) < target && lightness !== end) {
      lightness = direction < 0 ? Math.max(0, lightness - 0.001) : Math.min(1, lightness + 0.001);
      color = hexRound(at(lightness));
    }
    if (contrastRatio(color, against) < target) continue;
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

export function contrastReadout(inputs: Inputs): Readout {
  const pair = measure(inputs);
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
export function previewColors(inputs: Inputs): { text: string; background: string } | null {
  try {
    const pair = measure(inputs);
    return { text: toHex(pair.text), background: toHex(pair.background) };
  } catch {
    return null;
  }
}

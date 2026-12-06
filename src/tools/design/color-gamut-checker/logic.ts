import { differenceEuclidean, formatHex, parse, toGamut, type Color, type Rgb } from 'culori/fn';
// The CSS Color 4 spaces only: the main entry also registers a dozen that CSS cannot express.
import { p3 as toP3, rec2020 as toRec2020, rgb as toRgb } from 'culori/css';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The three RGB spaces checked, smallest first. culori names them rgb, p3 and rec2020. */
export type Gamut = 'rgb' | 'p3' | 'rec2020';
export const GAMUTS: readonly Gamut[] = ['rgb', 'p3', 'rec2020'];

/** Most colors one check takes: a long design-token file, not a dump. */
export const MAX_COLORS = 200;
/** Longer than any real CSS color, short enough that parsing it is instant. */
const MAX_LENGTH = 200;
/**
 * Channels this far outside 0..1 still count as inside. A color written in a
 * space converts to it and back with rounding of about 1e-7; anything an 8-bit
 * or a typed 4-decimal value can express is far larger than this.
 */
const EPSILON = 1e-5;

const to: Record<Gamut, (color: Color) => { r: number; g: number; b: number }> = {
  rgb: (color) => toRgb(color),
  p3: (color) => toP3(color),
  rec2020: (color) => toRec2020(color),
};
const mapped = {
  rgb: toGamut('rgb', 'oklch'),
  p3: toGamut('p3', 'oklch'),
};
const distance = differenceEuclidean('oklab');

/** Reads one CSS color, or bare hex digits. Throws a ToolError naming the text. */
export function readColor(input: string): Color {
  const text = input.trim();
  if (!text) throw new ToolError(s.empty);
  if (text.length > MAX_LENGTH) throw new ToolError(s.tooLong);
  const parsed = parse(text) ?? (/^[0-9a-f]{3,8}$/i.test(text) ? parse(`#${text}`) : undefined);
  if (!parsed) throw new ToolError(s.notAColor(text), { detail: s.examples });
  // culori leaves `none` channels undefined; CSS reads them as 0.
  const filled = { ...parsed } as Color & Record<string, unknown>;
  for (const key of Object.keys(filled)) {
    if (filled[key] === undefined) filled[key] = 0;
  }
  const channels = Object.entries(filled).filter(([key]) => key !== 'mode');
  if (channels.some(([, value]) => typeof value === 'number' && !Number.isFinite(value))) {
    throw new ToolError(s.notAColor(text), { detail: s.examples });
  }
  // CSS clamps the channels of rgb(), hsl() and hwb() when it parses them, so
  // rgb(300 0 0) is plain red; color(srgb 1.2 0 0) is not clamped.
  if (/^(rgba?|hsla?|hwb)\(/i.test(text)) {
    const ranged: Record<string, readonly string[]> = {
      rgb: ['r', 'g', 'b'],
      hsl: ['s', 'l'],
      hwb: ['w', 'b'],
    };
    for (const key of ranged[filled.mode] ?? []) {
      const value = filled[key];
      if (typeof value === 'number') filled[key] = Math.min(1, Math.max(0, value));
    }
  }
  return filled;
}

/** The color's channels in one of the three spaces, unclipped. */
export function channelsIn(color: Color, gamut: Gamut): [number, number, number] {
  const value = to[gamut](color);
  return [value.r, value.g, value.b];
}

/** True when every channel of the color in that space lies within 0..1. */
export function isInside(color: Color, gamut: Gamut): boolean {
  return channelsIn(color, gamut).every((v) => v >= -EPSILON && v <= 1 + EPSILON);
}

const clip = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);

/**
 * The color brought inside sRGB or Display P3. `map` follows CSS Color 4:
 * lower OKLCH chroma, keeping lightness and hue, until the color fits. `clip`
 * cuts each channel to 0..1, which is what a browser does when it has no map.
 */
export function fallback(
  color: Color,
  gamut: 'rgb' | 'p3',
  method: Options['method'],
): [number, number, number] {
  if (isInside(color, gamut)) return channelsIn(color, gamut).map(clip) as [number, number, number];
  if (method === 'clip') return channelsIn(color, gamut).map(clip) as [number, number, number];
  const value = mapped[gamut](color);
  return [clip(value.r), clip(value.g), clip(value.b)];
}

const round4 = (v: number) => {
  const text = (Math.round(v * 10000) / 10000).toFixed(4).replace(/\.?0+$/, '');
  return text === '-0' ? '0' : text;
};

export function hexOf(rgb: [number, number, number]): string {
  return formatHex({ mode: 'rgb', r: rgb[0], g: rgb[1], b: rgb[2] } satisfies Rgb);
}

export function p3Css(p3: [number, number, number]): string {
  return code`color(display-p3 ${round4(p3[0])} ${round4(p3[1])} ${round4(p3[2])})`;
}

/** How far the fallback moved, in OKLab distance times 100 (about 2 is just noticeable). */
export function shift(color: Color, gamut: 'rgb' | 'p3', rgb: [number, number, number]): number {
  const moved: Color = { mode: gamut, r: rgb[0], g: rgb[1], b: rgb[2] };
  const plain: Color = { ...color, alpha: 1 };
  return distance(plain, moved) * 100;
}

export type Check = {
  label: string;
  text: string;
  inside: Record<Gamut, boolean>;
  srgb: string;
  srgbShift: number;
  p3: string;
  p3Shift: number;
  translucent: boolean;
};

export type Entry = { label: string; text: string } & (
  { ok: true; check: Check } | { ok: false; error: string }
);

/** Splits pasted text into colors: one a line, optionally `name: color;`. */
export function splitLines(text: string): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/;\s*$/, '').trim();
    if (!line || line.startsWith('/*') || line.startsWith('//')) continue;
    const colon = line.indexOf(':');
    const value = colon > 0 ? line.slice(colon + 1).trim() : line;
    const label = colon > 0 ? line.slice(0, colon).trim() : line;
    out.push({ label, text: value });
  }
  return out;
}

export function check(label: string, text: string, method: Options['method']): Check {
  const color = readColor(text);
  const srgb = fallback(color, 'rgb', method);
  const p3 = fallback(color, 'p3', method);
  return {
    label,
    text,
    inside: {
      rgb: isInside(color, 'rgb'),
      p3: isInside(color, 'p3'),
      rec2020: isInside(color, 'rec2020'),
    },
    srgb: hexOf(srgb),
    srgbShift: shift(color, 'rgb', srgb),
    p3: p3Css(p3),
    p3Shift: shift(color, 'p3', p3),
    translucent: typeof color.alpha === 'number' && color.alpha < 1,
  };
}

function smallest(check: Check): string {
  if (check.inside.rgb) return s.fitsSrgb;
  if (check.inside.p3) return s.fitsP3;
  if (check.inside.rec2020) return s.fitsRec2020;
  return s.fitsNone;
}

const yesNo = (inside: boolean) => (inside ? s.inside : s.outside);
const shiftText = (value: number) =>
  value < 0.005 ? s.unchanged : s.shiftBy(formatNumber(value, 2));

export function inspect(text: string, options: Options): Readout {
  const lines = splitLines(text);
  if (!lines.length) throw new ToolError(s.empty);
  if (lines.length > MAX_COLORS) throw new ToolError(s.tooMany(lines.length, MAX_COLORS));

  if (lines.length === 1) {
    const only = lines[0]!;
    const result = check(only.label, only.text, options.method);
    const row = (label: string, inside: boolean): ReadoutRow => ({
      label,
      value: yesNo(inside),
      tone: inside ? 'ok' : 'warn',
    });
    return {
      summary: { tone: result.inside.rgb ? 'ok' : 'warn', text: smallest(result) },
      sections: [
        {
          kind: 'rows',
          title: s.gamuts,
          rows: [
            row(s.srgb, result.inside.rgb),
            row(s.p3, result.inside.p3),
            row(s.rec2020, result.inside.rec2020),
          ],
        },
        {
          kind: 'rows',
          title: options.method === 'map' ? s.fallbacksMapped : s.fallbacksClipped,
          rows: [
            {
              label: s.srgbFallback,
              value: result.srgb,
              mono: true,
              copy: true,
              hint: shiftText(result.srgbShift),
            },
            {
              label: s.p3Fallback,
              value: result.p3,
              mono: true,
              copy: true,
              hint: shiftText(result.p3Shift),
            },
          ],
        },
        ...(result.translucent
          ? [{ kind: 'note' as const, tone: 'info' as const, text: s.alphaNote }]
          : []),
        { kind: 'note', tone: 'neutral', text: s.shiftNote },
      ],
    };
  }

  const entries: Entry[] = lines.map(({ label, text: value }) => {
    try {
      return { label, text: value, ok: true, check: check(label, value, options.method) };
    } catch (error) {
      if (error instanceof ToolError)
        return { label, text: value, ok: false, error: error.message };
      throw error;
    }
  });
  const good = entries.filter((e): e is Entry & { ok: true } => e.ok).map((e) => e.check);
  const outsideSrgb = good.filter((c) => !c.inside.rgb).length;
  const unreadable = entries.length - good.length;
  return {
    summary: {
      tone: unreadable ? 'danger' : outsideSrgb ? 'warn' : 'ok',
      text: unreadable
        ? s.listSummaryUnreadable(good.length, outsideSrgb, unreadable)
        : s.listSummary(good.length, outsideSrgb),
    },
    sections: [
      {
        kind: 'table',
        title: options.method === 'map' ? s.fallbacksMapped : s.fallbacksClipped,
        columns: [s.color, s.srgb, s.p3, s.rec2020, s.srgbFallback, s.p3Fallback],
        rows: entries.map((entry) =>
          entry.ok
            ? [
                entry.label,
                yesNo(entry.check.inside.rgb),
                yesNo(entry.check.inside.p3),
                yesNo(entry.check.inside.rec2020),
                entry.check.srgb,
                entry.check.p3,
              ]
            : [entry.label, s.unreadable, '', '', '', ''],
        ),
      },
      ...(good.some((c) => c.translucent)
        ? [{ kind: 'note' as const, tone: 'info' as const, text: s.alphaNote }]
        : []),
    ],
  };
}

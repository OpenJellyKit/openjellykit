import {
  clampChroma,
  formatHex,
  formatHex8,
  getMode,
  parse,
  wcagContrast,
  type Color,
} from 'culori/fn';
// The CSS Color 4 spaces only: the main entry also registers a dozen that CSS cannot express.
import {
  hsl as toHsl,
  hwb as toHwb,
  lab as toLab,
  lch as toLch,
  oklab as toOklab,
  oklch as toOklch,
  rgb as toRgb,
} from 'culori/css';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { s } from './strings';

/**
 * How far outside 0 to 1 a channel may sit and still count as sRGB: half of one
 * 8-bit step, the point up to which HEX is the same with or without it. With no
 * slack, the rounding in the tool's own output reads back as out of gamut.
 */
const GAMUT_SLACK = 0.5 / 255;

export type ConvertedColor = {
  hex: string;
  rgb: string;
  hsl: string;
  hwb: string;
  oklch: string;
  oklab: string;
  lab: string;
  lch: string;
  cmyk: string;
  /** The same color as CSS a browser accepts, which the typed text may not be. */
  css: string;
  /** False when the input lies outside sRGB by more than HEX can tell apart. */
  inGamut: boolean;
  alpha: number;
  /**
   * Contrast with white and with black text. For a translucent color these are
   * the lowest it can give: over the backdrop nearest to the text color.
   */
  contrastWhite: number;
  contrastBlack: number;
};

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Rounds and removes negative zero and trailing zeros. */
function num(value: number | undefined, digits: number): string {
  const safe = Number.isFinite(value) ? (value as number) : 0;
  const rounded = Number(safe.toFixed(digits));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

const percent = (value: number | undefined, digits = 1) => `${num((value ?? 0) * 100, digits)}%`;

/** Chroma then hue. Without chroma a hue is only rounding noise, so it prints as 0. */
function polar(
  chroma: number | undefined,
  hue: number | undefined,
  chromaDigits: number,
  hueDigits: number,
): string {
  const c = num(chroma, chromaDigits);
  return `${c} ${c === '0' ? '0' : num(hue, hueDigits)}`;
}

function alphaSuffix(alpha: number): string {
  return alpha < 1 ? ` / ${num(alpha, 3)}` : '';
}

/**
 * Reads a parsed value the way CSS does. A `none` channel counts as 0, and the
 * notations that can only describe sRGB (hex, names, rgb(), hsl() and hwb()) are
 * clamped to it rather than treated as wide-gamut colors.
 */
function resolve(color: Color, text: string): Color {
  const channels = getMode(color.mode).channels.filter((channel) => channel !== 'alpha');
  const filled: Color = {
    ...Object.fromEntries(channels.map((channel) => [channel, 0])),
    ...color,
  };
  // culori reads "/ none" as no alpha at all, which would make the color opaque.
  if (/\/\s*none\s*\)$/i.test(text)) filled.alpha = 0;

  const legacy =
    filled.mode === 'hsl' ||
    filled.mode === 'hwb' ||
    (filled.mode === 'rgb' && !text.startsWith('color('));
  if (!legacy) return filled;
  // Saturation is capped before converting and the channels after, which is the
  // order Chromium and Firefox use.
  const rgb = toRgb(filled.mode === 'hsl' ? { ...filled, s: clamp01(filled.s) } : filled);
  return { ...rgb, r: clamp01(rgb.r), g: clamp01(rgb.g), b: clamp01(rgb.b) };
}

/** Parses any CSS color. Bare hex digits ("0b7c78") are accepted too. */
export function parseColor(input: string): Color {
  const text = input.trim();
  if (!text) throw new ToolError(s.enterAColor);
  const color = parse(text) ?? (/^[0-9a-f]{3,8}$/i.test(text) ? parse(`#${text}`) : undefined);
  if (!color) {
    throw new ToolError(s.thatIsNotA, {
      detail: s.try0b7c78Rgb11,
    });
  }
  return resolve(color, text);
}

export function convertColor(input: string): ConvertedColor {
  const color = parseColor(input);
  const alpha = color.alpha ?? 1;
  const exact = toRgb(color);
  const inGamut = [exact.r, exact.g, exact.b].every(
    (channel) => channel >= -GAMUT_SLACK && channel <= 1 + GAMUT_SLACK,
  );
  // Out-of-gamut colors are brought inside sRGB by reducing chroma, which keeps
  // lightness and hue, rather than by clipping channels.
  const rgb = inGamut ? exact : toRgb(clampChroma(color, 'oklch'));
  const r = clamp01(rgb.r);
  const g = clamp01(rgb.g);
  const b = clamp01(rgb.b);
  const opaque = { mode: 'rgb' as const, r, g, b };
  const hsl = toHsl(opaque);
  const hwb = toHwb(opaque);
  const oklch = toOklch(color);
  const oklab = toOklab(color);
  const lab = toLab(color);
  const lch = toLch(color);

  // At 0% and 100% lightness every saturation is the same black or white, and
  // without saturation every hue is the same grey.
  const lightness = percent(hsl.l);
  const saturation = lightness === '0%' || lightness === '100%' ? '0%' : percent(hsl.s);
  const hslHue = saturation === '0%' ? '0' : num(hsl.h, 1);
  // Whiteness and blackness that add up to the whole color leave a grey as well.
  const whiteness = num(hwb.w * 100, 1);
  const blackness = num(hwb.b * 100, 1);
  const hwbHue = Number(whiteness) + Number(blackness) > 99.95 ? '0' : num(hwb.h, 1);

  const key = 1 - Math.max(r, g, b);
  const ink = (channel: number) => (key >= 1 ? 0 : (1 - channel - key) / (1 - key));
  const hex = alpha < 1 ? formatHex8({ ...opaque, alpha }) : formatHex(opaque);
  // OKLab, LAB and LCH carry enough decimals that pasting one back in gives the
  // same HEX, for every one of the 16.7 million 8-bit colors. OKLCH would need 5
  // decimals of chroma and 2 of hue to do the same. It keeps 4 and 1 because a
  // shared interaction test expects its present text for red.
  const oklchText = `oklch(${percent(oklch.l, 2)} ${polar(oklch.c, oklch.h, 4, 1)}${alphaSuffix(alpha)})`;
  // What is behind a translucent color changes how light it looks, so each
  // ratio is taken over the backdrop that leaves the text hardest to read.
  const over = (backdrop: number) => ({
    mode: 'rgb' as const,
    r: r * alpha + backdrop * (1 - alpha),
    g: g * alpha + backdrop * (1 - alpha),
    b: b * alpha + backdrop * (1 - alpha),
  });

  return {
    hex,
    rgb: `rgb(${num(r * 255, 0)} ${num(g * 255, 0)} ${num(b * 255, 0)}${alphaSuffix(alpha)})`,
    hsl: `hsl(${hslHue} ${saturation} ${lightness}${alphaSuffix(alpha)})`,
    hwb: `hwb(${hwbHue} ${whiteness}% ${blackness}%${alphaSuffix(alpha)})`,
    oklch: oklchText,
    oklab: `oklab(${percent(oklab.l, 2)} ${num(oklab.a, 5)} ${num(oklab.b, 5)}${alphaSuffix(alpha)})`,
    lab: `lab(${num(lab.l, 2)} ${num(lab.a, 2)} ${num(lab.b, 2)}${alphaSuffix(alpha)})`,
    lch: `lch(${num(lch.l, 2)} ${polar(lch.c, lch.h, 2, 2)}${alphaSuffix(alpha)})`,
    cmyk: `cmyk(${percent(ink(r), 0)} ${percent(ink(g), 0)} ${percent(ink(b), 0)} ${percent(key, 0)})`,
    css: inGamut ? hex : oklchText,
    inGamut,
    alpha,
    contrastWhite: wcagContrast(over(1), '#fff'),
    contrastBlack: wcagContrast(over(0), '#000'),
  };
}

/** The WCAG 2 conformance a contrast ratio reaches for normal-size text. */
export function contrastGrade(ratio: number): { label: string; tone: 'ok' | 'warn' | 'danger' } {
  if (ratio >= 7) return { label: 'AAA', tone: 'ok' };
  if (ratio >= 4.5) return { label: 'AA', tone: 'ok' };
  if (ratio >= 3) return { label: s.aaForLargeTextOnly, tone: 'warn' };
  return { label: s.fails, tone: 'danger' };
}

export function colorReadout(input: string): Readout {
  const color = convertColor(input);
  const white = contrastGrade(color.contrastWhite);
  const black = contrastGrade(color.contrastBlack);
  const row = (label: string, value: string) => ({ label, value, mono: true, copy: true });
  return {
    sections: [
      ...(color.inGamut
        ? []
        : [
            {
              kind: 'note' as const,
              tone: 'warn' as const,
              text: s.thisColorIsOutside,
            },
          ]),
      {
        kind: 'rows',
        title: s.forScreens,
        rows: [
          row('HEX', color.hex),
          row('RGB', color.rgb),
          row('HSL', color.hsl),
          row('HWB', color.hwb),
        ],
      },
      {
        kind: 'rows',
        title: s.perceptual,
        rows: [
          row('OKLCH', color.oklch),
          row(s.oklab, color.oklab),
          row('LAB', color.lab),
          row('LCH', color.lch),
        ],
      },
      { kind: 'rows', title: s.forPrintApproximate, rows: [row('CMYK', color.cmyk)] },
      {
        kind: 'rows',
        title: s.contrastAsABackground,
        rows: [
          {
            label: s.withWhiteText,
            value: `${num(color.contrastWhite, 2)} : 1`,
            hint: white.label,
            tone: white.tone,
            mono: true,
          },
          {
            label: s.withBlackText,
            value: `${num(color.contrastBlack, 2)} : 1`,
            hint: black.label,
            tone: black.tone,
            mono: true,
          },
        ],
      },
      ...(color.alpha < 1
        ? [
            {
              kind: 'note' as const,
              tone: 'info' as const,
              text: s.translucentContrast,
            },
          ]
        : []),
    ],
  };
}

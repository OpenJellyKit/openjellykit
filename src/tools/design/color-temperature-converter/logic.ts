import { formatHex } from 'culori/fn';
// The CSS Color 4 spaces only: the main entry also registers a dozen that CSS cannot express.
import { lrgb as toLinear, rgb as toRgb } from 'culori/css';
import { readableOn } from '@/engines/css-color';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

export type Locus = Inputs['locus'];

/**
 * The temperatures each formula is defined for. The black-body curve is the
 * Kim et al. cubic-spline fit to the Planckian locus; the daylight curve is
 * the CIE formula for the D series of illuminants.
 */
export const RANGE: Record<Locus, { min: number; max: number }> = {
  planck: { min: 1667, max: 25000 },
  daylight: { min: 4000, max: 25000 },
};

/** CIE 1931 chromaticity of a light at `kelvin` on the chosen locus. */
export function chromaticity(kelvin: number, locus: Locus): { x: number; y: number } {
  const t = kelvin;
  const t2 = t * t;
  const t3 = t2 * t;
  if (locus === 'daylight') {
    const x =
      t <= 7000
        ? -4.607e9 / t3 + 2.9678e6 / t2 + 0.09911e3 / t + 0.244063
        : -2.0064e9 / t3 + 1.9018e6 / t2 + 0.24748e3 / t + 0.23704;
    return { x, y: -3 * x * x + 2.87 * x - 0.275 };
  }
  const x =
    t <= 4000
      ? -0.2661239e9 / t3 - 0.2343589e6 / t2 + 0.8776956e3 / t + 0.17991
      : -3.0258469e9 / t3 + 2.1070379e6 / t2 + 0.2226347e3 / t + 0.24039;
  const x2 = x * x;
  const x3 = x2 * x;
  const y =
    t <= 2222
      ? -1.1063814 * x3 - 1.3481102 * x2 + 2.18555832 * x - 0.20219683
      : t <= 4000
        ? -0.9549476 * x3 - 1.37418593 * x2 + 2.09137015 * x - 0.16748867
        : 3.081758 * x3 - 5.8733867 * x2 + 3.75112997 * x - 0.37001483;
  return { x, y };
}

export type Light = {
  kelvin: number;
  x: number;
  y: number;
  /** 8-bit sRGB channels. */
  rgb: [number, number, number];
  hex: string;
  /** True when a channel came out negative, so the hue had to be cut to fit sRGB. */
  clipped: boolean;
};

/**
 * The sRGB color of a light at `kelvin`, at the brightness where its
 * strongest channel is full. Only its hue is meaningful: a real lamp's
 * brightness depends on its power, not its temperature.
 */
export function temperatureToColor(kelvin: number, locus: Locus): Light {
  if (!Number.isFinite(kelvin)) throw new ToolError(s.enterKelvin);
  const range = RANGE[locus];
  if (kelvin < range.min || kelvin > range.max) {
    throw new ToolError(
      locus === 'planck'
        ? s.outOfRangePlanck(range.min, range.max)
        : s.outOfRangeDaylight(range.min, range.max),
    );
  }
  const { x, y } = chromaticity(kelvin, locus);
  const linear = toLinear({ mode: 'xyz65', x: x / y, y: 1, z: (1 - x - y) / y });
  const channels = [linear.r, linear.g, linear.b];
  const clipped = channels.some((v) => v < -1e-9);
  const positive = channels.map((v) => Math.max(0, v));
  const top = Math.max(...positive);
  const [r, g, b] = positive.map((v) => v / top) as [number, number, number];
  const encoded = toRgb({ mode: 'lrgb', r, g, b });
  const to8 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  const rgb: [number, number, number] = [to8(encoded.r), to8(encoded.g), to8(encoded.b)];
  return {
    kelvin,
    x,
    y,
    rgb,
    hex: formatHex({ mode: 'rgb', r: rgb[0] / 255, g: rgb[1] / 255, b: rgb[2] / 255 }),
    clipped,
  };
}

/** Temperatures shown in the strip, chosen to cover common light sources. */
export const STRIP: Record<Locus, readonly number[]> = {
  planck: [1700, 2000, 2400, 2700, 3000, 3500, 4000, 5000, 5500, 6500, 8000, 10000, 15000, 25000],
  daylight: [4000, 4500, 5000, 5500, 6000, 6500, 7000, 8000, 10000, 15000, 25000],
};

export type Swatch = { kelvin: number; hex: string; ink: string };

export function strip(locus: Locus): Swatch[] {
  return STRIP[locus].map((kelvin) => {
    const light = temperatureToColor(kelvin, locus);
    const ink = readableOn({ r: light.rgb[0] / 255, g: light.rgb[1] / 255, b: light.rgb[2] / 255 });
    return { kelvin, hex: light.hex, ink };
  });
}

/** What kind of light a temperature looks like, for the summary. */
export function describe(kelvin: number): string {
  if (kelvin < 2000) return s.candle;
  if (kelvin < 3200) return s.warm;
  if (kelvin < 4500) return s.neutral;
  if (kelvin < 7000) return s.daylightLike;
  return s.cool;
}

export function calculate(inputs: Inputs): Readout {
  const light = temperatureToColor(inputs.kelvin, inputs.locus);
  const kelvin = formatNumber(inputs.kelvin, 0);
  const [r, g, b] = light.rgb;
  return {
    summary: { tone: 'neutral', text: s.summary(kelvin, light.hex, describe(inputs.kelvin)) },
    sections: [
      { kind: 'stats', stats: [{ label: s.hex, value: light.hex, hint: describe(inputs.kelvin) }] },
      {
        kind: 'rows',
        rows: [
          { label: s.hex, value: light.hex, mono: true, copy: true },
          { label: s.rgb, value: code`rgb(${r} ${g} ${b})`, mono: true, copy: true },
          {
            label: s.xy,
            value: s.xyValue(formatNumber(light.x, 4), formatNumber(light.y, 4)),
            mono: true,
          },
          {
            label: s.mired,
            value: formatNumber(1e6 / inputs.kelvin, 1),
            mono: true,
            hint: s.miredHint,
          },
        ],
      },
      ...(light.clipped ? [{ kind: 'note' as const, tone: 'warn' as const, text: s.clipped }] : []),
      { kind: 'note', tone: 'neutral', text: s.brightnessNote },
    ],
  };
}

/** The swatch color for the form, or null while the input is out of range. */
export function swatchHex(inputs: Inputs): string | null {
  try {
    return temperatureToColor(inputs.kelvin, inputs.locus).hex;
  } catch {
    return null;
  }
}

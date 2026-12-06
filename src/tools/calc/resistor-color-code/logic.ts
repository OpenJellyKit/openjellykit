import { tidy } from '@/engines/number-display';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection, ReadoutStat } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { DigitColor, Inputs, MultiplierColor, TempcoColor, ToleranceColor } from './options';
import { s } from './strings';

export type Color = MultiplierColor | ToleranceColor;

/** Band colors and their meanings, as IEC 60062:2016 assigns them. */
export const DIGIT: Record<DigitColor, number> = {
  black: 0,
  brown: 1,
  red: 2,
  orange: 3,
  yellow: 4,
  green: 5,
  blue: 6,
  violet: 7,
  grey: 8,
  white: 9,
};

const DIGIT_COLORS = Object.keys(DIGIT) as DigitColor[];

/** The power of ten each multiplier color stands for. */
export const MULTIPLIER: Record<MultiplierColor, number> = {
  ...DIGIT,
  gold: -1,
  silver: -2,
};

/** Tolerance in percent. */
export const TOLERANCE: Record<ToleranceColor, number> = {
  brown: 1,
  red: 2,
  orange: 0.05,
  yellow: 0.02,
  green: 0.5,
  blue: 0.25,
  violet: 0.1,
  grey: 0.01,
  gold: 5,
  silver: 10,
  none: 20,
};

/** Temperature coefficient in parts per million per kelvin. */
export const TEMPCO: Record<TempcoColor, number> = {
  black: 250,
  brown: 100,
  red: 50,
  orange: 15,
  yellow: 25,
  green: 20,
  blue: 10,
  violet: 5,
  grey: 1,
};

export const COLOR_NAME: Record<Color, string> = {
  black: s.black,
  brown: s.brown,
  red: s.red,
  orange: s.orange,
  yellow: s.yellow,
  green: s.green,
  blue: s.blue,
  violet: s.violet,
  grey: s.grey,
  white: s.white,
  gold: s.gold,
  silver: s.silver,
  none: s.none,
};

/** IEC 60063 preferred numbers, as the first two or three significant digits. */
const E24 = [
  10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91,
];
const E96 = [
  100, 102, 105, 107, 110, 113, 115, 118, 121, 124, 127, 130, 133, 137, 140, 143, 147, 150, 154,
  158, 162, 165, 169, 174, 178, 182, 187, 191, 196, 200, 205, 210, 215, 221, 226, 232, 237, 243,
  249, 255, 261, 267, 274, 280, 287, 294, 301, 309, 316, 324, 332, 340, 348, 357, 365, 374, 383,
  392, 402, 412, 422, 432, 442, 453, 464, 475, 487, 499, 511, 523, 536, 549, 562, 576, 590, 604,
  619, 634, 649, 665, 681, 698, 715, 732, 750, 768, 787, 806, 825, 845, 866, 887, 909, 931, 953,
  976,
];

/** Each series as three-digit significands from 100 to 999. */
export const E_SERIES: ReadonlyArray<readonly [string, ReadonlySet<number>]> = [
  ['E6', new Set(E24.filter((_, i) => i % 4 === 0).map((n) => n * 10))],
  ['E12', new Set(E24.filter((_, i) => i % 2 === 0).map((n) => n * 10))],
  ['E24', new Set(E24.map((n) => n * 10))],
  ['E48', new Set(E96.filter((_, i) => i % 2 === 0))],
  ['E96', new Set(E96)],
];

/** The E-series that hold a value written as significant digits (leading digit not zero). */
export function seriesOf(digits: string): string[] {
  const trimmed = digits.replace(/0+$/, '');
  if (trimmed.length === 0 || trimmed.length > 3) return [];
  const significand = Number(trimmed.padEnd(3, '0'));
  return E_SERIES.filter(([, values]) => values.has(significand)).map(([name]) => name);
}

/** A value of digits × 10^exponent ohms. */
export type Resistance = { digits: string; exponent: number };

export function ohms({ digits, exponent }: Resistance): number {
  const n = Number(digits);
  return tidy(exponent < 0 ? n / 10 ** -exponent : n * 10 ** exponent);
}

const OHM_PREFIXES = ['', 'k', 'M', 'G', 'T'];

/** 4700 → "4.7 kΩ", 0.47 → "0.47 Ω". */
export function formatOhms(value: number): string {
  if (value === 0) return code`0 Ω`;
  let step = Math.max(0, Math.min(4, Math.floor(Math.log10(Math.abs(value)) / 3)));
  let mantissa = Number((value / 1000 ** step).toPrecision(6));
  if (Math.abs(mantissa) >= 1000 && step < 4) {
    step += 1;
    mantissa = Number((value / 1000 ** step).toPrecision(6));
  }
  return code`${String(mantissa)} ${OHM_PREFIXES[step] ?? ''}Ω`;
}

const PLAIN = /^(\d+(?:\.\d*)?|\.\d+)\s*([kKMG]?)$/;
// RKM notation (IEC 60062): the letter stands where the decimal point goes. 4k7, 0R47, R10, 1M5.
const RKM = /^(\d*)([RrKkMG])(\d+)$/;
const LETTER_POWER: Record<string, number> = { '': 0, R: 0, r: 0, k: 3, K: 3, M: 6, G: 9 };
const UNIT_SUFFIXES = ['ohms', 'ohm', 'ω'];

/** Reads a resistance as digits and a power of ten, keeping it exact. */
export function parseResistance(text: string): Resistance {
  let body = text.trim();
  if (!body) throw new ToolError(s.enterValue);
  const lower = body.toLowerCase();
  const unit = UNIT_SUFFIXES.find((suffix) => lower.endsWith(suffix));
  if (unit) body = body.slice(0, body.length - unit.length).trim();
  // A trailing R is the ohm sign in RKM notation: 47R is 47 ohms.
  if (/^\d+(?:\.\d+)?[Rr]$/.test(body)) body = body.slice(0, -1);
  const match = PLAIN.exec(body) ?? RKM.exec(body);
  if (!match) throw new ToolError(s.notAValue(text.trim()), { detail: s.notAValueDetail });
  let whole: string;
  let fraction: string;
  let letter: string;
  if (match.length === 3) {
    [whole = '', fraction = ''] = (match[1] ?? '').split('.');
    letter = match[2] ?? '';
  } else {
    whole = match[1] ?? '';
    letter = match[2] ?? '';
    fraction = match[3] ?? '';
  }
  let digits = `${whole}${fraction}`.replace(/^0+/, '');
  let exponent = (LETTER_POWER[letter] ?? 0) - fraction.length;
  const trailing = /0*$/.exec(digits)?.[0].length ?? 0;
  digits = digits.slice(0, digits.length - trailing);
  exponent += trailing;
  if (!digits) throw new ToolError(s.zeroOhm, { detail: s.zeroOhmDetail });
  return { digits, exponent };
}

export type BandCount = Inputs['bands'];

const SIGNIFICANT: Record<BandCount, number> = { '4': 2, '5': 3, '6': 3 };

export type BandRole = 'digit' | 'multiplier' | 'tolerance' | 'tempco';
export type Band = { color: Color; role: BandRole };

export type Reading = {
  resistance: Resistance;
  tolerance: ToleranceColor;
  tempco?: TempcoColor;
  bands: Band[];
};

/** The multiplier band for a power of ten from -2 to 9 (the caller checks the range). */
function multiplierColor(exponent: number): MultiplierColor {
  return (
    (Object.keys(MULTIPLIER) as MultiplierColor[]).find(
      (color) => MULTIPLIER[color] === exponent,
    ) ?? 'black'
  );
}

function finish(
  digitColors: DigitColor[],
  multiplier: MultiplierColor,
  tolerance: ToleranceColor,
  tempco: TempcoColor | undefined,
): Reading {
  const digits = digitColors.map((color) => DIGIT[color]).join('');
  const bands: Band[] = [
    ...digitColors.map((color): Band => ({ color, role: 'digit' })),
    { color: multiplier, role: 'multiplier' },
  ];
  if (tolerance !== 'none') bands.push({ color: tolerance, role: 'tolerance' });
  if (tempco) bands.push({ color: tempco, role: 'tempco' });
  return { resistance: { digits, exponent: MULTIPLIER[multiplier] }, tolerance, tempco, bands };
}

/** Colors to value. */
export function decode(inputs: Inputs): Reading {
  const digitColors =
    inputs.bands === '4' ? [inputs.d1, inputs.d2] : [inputs.d1, inputs.d2, inputs.d3];
  return finish(
    digitColors,
    inputs.multiplier,
    inputs.tolerance,
    inputs.bands === '6' ? inputs.tempco : undefined,
  );
}

/** Value to colors. */
export function encode(inputs: Inputs): Reading {
  const parsed = parseResistance(inputs.value);
  const count = SIGNIFICANT[inputs.bands];
  if (parsed.digits.length > count) {
    throw new ToolError(s.tooPrecise(formatOhms(ohms(parsed)), count, Number(inputs.bands)), {
      detail: s.tooPreciseDetail,
    });
  }
  const pad = count - parsed.digits.length;
  const digits = parsed.digits.padEnd(count, '0');
  const exponent = parsed.exponent - pad;
  if (exponent < -2 || exponent > 9) {
    const low = ohms({ digits: `1${'0'.repeat(count - 1)}`, exponent: -2 });
    const high = ohms({ digits: '9'.repeat(count), exponent: 9 });
    throw new ToolError(s.outOfRange(formatOhms(low), formatOhms(high)));
  }
  const digitColors = [...digits].map((d) => DIGIT_COLORS[Number(d)] ?? 'black');
  return finish(
    digitColors,
    multiplierColor(exponent),
    inputs.tolerance,
    inputs.bands === '6' ? inputs.tempco : undefined,
  );
}

function meaning(band: Band): string {
  switch (band.role) {
    case 'digit':
      return s.digitMeaning(DIGIT[band.color as DigitColor]);
    case 'multiplier': {
      const exponent = MULTIPLIER[band.color as MultiplierColor];
      return s.multiplierMeaning(formatFactor(exponent));
    }
    case 'tolerance':
      return s.toleranceMeaning(String(TOLERANCE[band.color as ToleranceColor]));
    case 'tempco':
      return s.tempcoMeaning(TEMPCO[band.color as TempcoColor]);
  }
}

function formatFactor(exponent: number): string {
  if (exponent < 0) return String(tidy(10 ** exponent));
  return (10 ** exponent).toLocaleString('en-US');
}

export function calculate(inputs: Inputs): Readout {
  const reading = inputs.mode === 'decode' ? decode(inputs) : encode(inputs);
  const value = ohms(reading.resistance);
  const shown = formatOhms(value);
  const percent = TOLERANCE[reading.tolerance];
  const toleranceText = s.toleranceValue(String(percent));
  const low = formatOhms(tidy(value * (1 - percent / 100), 12));
  const high = formatOhms(tidy(value * (1 + percent / 100), 12));
  const colors = s.colorList(reading.bands.map((band) => COLOR_NAME[band.color]));

  const stats: ReadoutStat[] = [
    { label: s.resistance, value: shown },
    { label: s.toleranceStat, value: toleranceText },
    { label: s.range, value: s.rangeValue(low, high) },
  ];
  if (reading.tempco) {
    const ppm = TEMPCO[reading.tempco];
    stats.push({
      label: s.tempcoStat,
      value: s.tempcoValue(ppm),
      hint: s.tempcoHint(formatOhms(tidy((value * ppm) / 1e6, 12))),
    });
  }

  const notes: ReadoutSection[] = [];
  if (inputs.mode === 'decode' && reading.bands[0]?.color === 'black') {
    notes.push({ kind: 'note', tone: 'warn', text: s.blackFirst });
  }
  const series = seriesOf(reading.resistance.digits.replace(/^0+/, ''));
  notes.push(
    series.length > 0
      ? { kind: 'note', tone: 'info', text: s.series(s.seriesJoin(series)) }
      : { kind: 'note', tone: 'warn', text: s.notInSeries },
  );

  return {
    summary: {
      tone: 'ok',
      text:
        inputs.mode === 'decode'
          ? s.summaryDecode(shown, toleranceText)
          : s.summaryEncode(shown, colors),
    },
    sections: [
      { kind: 'stats', stats },
      {
        kind: 'table',
        title: s.bandsTitle,
        columns: [s.bandColumn, s.colorColumn, s.meaningColumn],
        rows: reading.bands.map((band, index) => [
          String(index + 1),
          COLOR_NAME[band.color],
          meaning(band),
        ]),
        numeric: [0],
      },
      ...notes,
    ],
  };
}

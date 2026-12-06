import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/color-gamut-checker', {
  inputLabel: 'Colors, one a line',
  placeholder: 'oklch(70% 0.25 145)\n--accent: color(display-p3 1 0.2 0.1);',
  sample:
    '--brand: #0b7c78;\n--accent: oklch(68% 0.26 32);\n--highlight: color(display-p3 0.2 0.95 0.4);\n--laser: color(rec2020 0 0.95 0.1);\n--soft: lab(72% 20 -30);',
  emptyHint: 'Enter a CSS color to see which gamuts it fits and what it falls back to.',
  resultTitle: 'Gamut',
  method: 'Fallback',
  methodMap: 'Map chroma',
  methodClip: 'Clip channels',
  methodHelp:
    'Map lowers chroma and keeps lightness and hue, as CSS Color 4 describes. Clip cuts each channel to its limit.',
  empty: 'Enter a color.',
  tooLong: 'That is too long to be a color.',
  notAColor: (text: string) => `“${text}” is not a color this tool recognises.`,
  examples:
    'Try a hex code such as #0b7c78, oklch(70% 0.25 145), color(display-p3 1 0 0), lab(60% 70 50) or a name such as teal.',
  tooMany: (count: number, max: number) =>
    `That is ${count} colors. This tool checks up to ${max} at a time.`,
  gamuts: 'Fits inside',
  srgb: 'sRGB',
  p3: 'Display P3',
  rec2020: 'Rec. 2020',
  inside: 'Inside',
  outside: 'Outside',
  fitsSrgb: 'Inside sRGB, so it shows the same on every screen.',
  fitsP3:
    'Outside sRGB but inside Display P3: wide-gamut screens show it, others need the fallback.',
  fitsRec2020: 'Outside Display P3 but inside Rec. 2020: few screens show it as written.',
  fitsNone: 'Outside Rec. 2020 as well: no screen can show this color as written.',
  fallbacksMapped: 'Fallbacks, chroma mapped',
  fallbacksClipped: 'Fallbacks, channels clipped',
  srgbFallback: 'sRGB fallback',
  p3Fallback: 'Display P3 fallback',
  unchanged: 'Unchanged',
  shiftBy: (amount: string) => `Moved ${amount} (OKLab distance × 100)`,
  shiftNote:
    'The shift is the OKLab distance between the color as written and its fallback, times 100. Below about 2 most people cannot see a difference side by side.',
  alphaNote:
    'Transparency does not affect a gamut, so alpha is left out of the check and the fallbacks.',
  color: 'Color',
  unreadable: 'Not a color',
  listSummary: (checked: number, outside: number) =>
    outside === 0
      ? `Colors checked: ${checked}. All are inside sRGB.`
      : `Colors checked: ${checked}. Outside sRGB: ${outside}.`,
  listSummaryUnreadable: (checked: number, outside: number, unreadable: number) =>
    plural(unreadable, {
      one: `Colors checked: ${checked}. Outside sRGB: ${outside}. One line is not a color.`,
      other: `Colors checked: ${checked}. Outside sRGB: ${outside}. ${unreadable} lines are not colors.`,
    }),
});

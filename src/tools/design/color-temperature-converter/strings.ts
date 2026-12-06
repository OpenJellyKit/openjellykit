import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/color-temperature-converter', {
  formTitle: 'Temperature',
  resultTitle: 'Color',
  kelvin: 'Color temperature',
  kelvinUnit: 'K',
  locus: 'Light source',
  planck: 'Black body',
  daylight: 'Daylight',
  locusHelp:
    'Black body follows a glowing filament (1667 to 25000 K). Daylight follows the CIE D series, where 6504 K is the D65 white of sRGB (4000 to 25000 K).',
  enterKelvin: 'Enter a temperature in kelvin.',
  outOfRangePlanck: (min: number, max: number) =>
    `The black-body formula covers ${min} to ${max} K. Enter a temperature in that range.`,
  outOfRangeDaylight: (min: number, max: number) =>
    `The daylight formula covers ${min} to ${max} K. Enter a temperature in that range, or switch to Black body for warmer light.`,
  hex: 'HEX',
  rgb: 'RGB',
  xy: 'CIE 1931 x, y',
  xyValue: (x: string, y: string) => `${x}, ${y}`,
  mired: 'Mired',
  miredHint: 'One million divided by the temperature, used for lighting gels and filters.',
  summary: (kelvin: string, hex: string, kind: string) => `${kelvin} K is about ${hex}: ${kind}`,
  candle: 'candle and fire light.',
  warm: 'warm white, like household bulbs.',
  neutral: 'neutral white, like halogen and office light.',
  daylightLike: 'daylight white.',
  cool: 'cool, bluish light, like shade or an overcast sky.',
  clipped:
    'This light is more saturated than sRGB can show, so the color shown is the nearest one sRGB can display.',
  brightnessNote:
    'The color is scaled so its strongest channel is full. A temperature fixes the tint of a light, not how bright it is.',
  swatch: 'Swatch',
  swatchOf: (kelvin: string, hex: string) => `Swatch of ${kelvin} K light, ${hex}`,
  stripTitle: 'Temperatures to compare',
  stripHint: 'Choose one to use it.',
  stripItem: (kelvin: string) => `${kelvin} K`,
  stripItemHex: (hex: string) => `, color ${hex}`,
  current: 'Current',
});

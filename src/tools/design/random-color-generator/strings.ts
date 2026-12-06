import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/random-color-generator', {
  noun: 'color',
  format: 'Format',
  allThree: 'All three',
  hueFrom: 'Hue from',
  hueTo: 'Hue to',
  hueHelp:
    'A range that ends below where it starts wraps through red: 330° to 30° gives reds only.',
  deg: '°',
  satMin: 'Saturation at least',
  satMax: 'Saturation at most',
  lightMin: 'Lightness at least',
  lightMax: 'Lightness at most',
  satOrder: 'The lowest saturation is above the highest. Lower “at least” or raise “at most”.',
  lightOrder: 'The lowest lightness is above the highest. Lower “at least” or raise “at most”.',
  swatchOf: (value: string) => `Swatch of ${value}`,
});

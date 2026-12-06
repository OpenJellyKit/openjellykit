import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/color-blindness-simulator', {
  palette: 'Palette',
  paletteHelp:
    'Colors separated by spaces, commas or new lines. Shown when no image is loaded. Up to 48 colors.',
  palettePlaceholder: '#0b7c78, #e4572e, rgb(243 167 18)…',
  kind: 'Vision type',
  protan: 'Protanopia: no red cones',
  deutan: 'Deuteranopia: no green cones',
  tritan: 'Tritanopia: no blue cones',
  achroma: 'Achromatopsia: no color',
  severity: 'Severity',
  severityHelp:
    'Below 100% approximates the milder, more common forms: protanomaly, deuteranomaly and tritanomaly.',
  layout: 'Show',
  side: 'Side by side',
  simulated: 'Simulated only',
  chooseImage: 'Choose an image to simulate',
  imageHint: 'Optional. Without one, the palette is shown.',
  emptyPalette: 'Enter at least one color, or choose an image.',
  tooMany: (count: number) => `That is ${count} colors. This tool shows up to 48 at a time.`,
  notAColor: (position: number, text: string) =>
    `Color ${position}, “${text}”, is not a color this tool recognises.`,
  altSide: (kind: string) =>
    `Preview: the original on the left and, on the right, how it might look with ${kind}.`,
  altOnly: (kind: string) => `Preview: how it might look with ${kind}.`,
  asSeen: 'Palette as seen',
  confusable: (pairs: string) =>
    `With this vision, these palette colors may be hard to tell apart: ${pairs}.`,
  pair: (a: string, b: string) => `${a} and ${b}`,
  noConfusion: 'Every pair of palette colors stays distinguishable with this vision.',
  protanName: 'protanopia',
  deutanName: 'deuteranopia',
  tritanName: 'tritanopia',
  achromaName: 'achromatopsia',
  protanomalyName: (percent: number) => `protanomaly at ${percent}%`,
  deutanomalyName: (percent: number) => `deuteranomaly at ${percent}%`,
  tritanomalyName: (percent: number) => `tritanomaly at ${percent}%`,
  partialAchromaName: (percent: number) => `partial color loss at ${percent}%`,
});

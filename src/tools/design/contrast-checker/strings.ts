import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/contrast-checker', {
  colors: 'Colors',
  result: 'Contrast',
  text: 'Text color',
  background: 'Background color',
  textPlaceholder: '#767676, rgb(0 0 0 / 0.6)…',
  backgroundPlaceholder: '#ffffff, white, oklch(98% 0 0)…',
  anyCss: 'Any CSS color: hex, rgb(), hsl(), oklch() or a name. Text may be translucent.',
  pickText: 'Pick the text color',
  pickBackground: 'Pick the background color',
  swap: 'Swap colors',
  enterText: 'Enter a text color.',
  enterBackground: 'Enter a background color.',
  inText: (message: string) => `Text color: ${message}`,
  inBackground: (message: string) => `Background color: ${message}`,
  ratio: 'Contrast ratio',
  ratioValue: (ratio: string) => `${ratio} : 1`,
  needs: (ratio: string) => `Needs ${ratio} : 1`,
  summary: (ratio: string, verdict: string) => `Contrast ${ratio} : 1. ${verdict}`,
  verdictAaa: 'Passes AAA for all text.',
  verdictAa: 'Passes AA for all text; AAA for large text only.',
  verdictLarge: 'Passes AA for large text and interface parts only.',
  verdictFail: 'Fails every WCAG 2 text level.',
  wcag: 'WCAG 2 levels',
  normalAa: 'Normal text, AA',
  normalAaa: 'Normal text, AAA',
  largeAa: 'Large text, AA',
  largeAaa: 'Large text, AAA',
  ui: 'Interface parts and graphics',
  pass: 'Pass',
  fail: 'Fail',
  suggestions: 'Nearest passing colors',
  textFor: (level: string) => `Text color for ${level}`,
  backgroundFor: (level: string) => `Background for ${level}`,
  suggestionHint: (ratio: string) => `Same hue, ${ratio} : 1`,
  unreachable: 'Not reachable',
  unreachableHint: 'No lightness of this hue gets there against the other color.',
  allPass: 'These colors already pass AAA, so no change is needed.',
  largeNote:
    'Large text is at least 24 px (18 pt) regular, or about 18.7 px (14 pt) bold. Ratios are cut, not rounded, to two decimals, so 4.499 shows as 4.49 and fails.',
  translucentText:
    'The text color is translucent, so it is measured as it would be painted over the background.',
  translucentBackground:
    'The background is translucent, so it is measured as if the page behind it were white.',
  preview: 'Preview',
  sampleLarge: 'Large heading text',
  sampleNormal:
    'Body text at 16 px. The quick brown fox jumps over the lazy dog, and the readers who need contrast most can still follow along.',
  previewOf: (text: string, background: string) =>
    `Preview of ${text} text on a ${background} background`,
});

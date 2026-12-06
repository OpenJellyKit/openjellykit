import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  format: field.select(
    s.format,
    { code128: s.code128, code39: s.code39, ean13: s.ean13, ean8: s.ean8, upca: s.upca },
    'code128',
  ),
  // No maxLength: the browser would cut a paste short without a word; the logic says what fits.
  value: field.text(s.value, 'SHIP-2026-00417', {
    placeholder: s.valuePlaceholder,
    mono: true,
    help: s.valueHelp,
  }),
  moduleWidth: field.slider(
    s.barWidth,
    3,
    { min: 1, max: 6, step: 1, unit: s.px },
    {
      help: s.barWidthHelp,
    },
  ),
  barHeight: field.slider(s.barHeight, 120, { min: 20, max: 400, step: 10, unit: s.px }),
  margin: field.slider(
    s.margin,
    10,
    { min: 0, max: 30, step: 1, unit: s.modules },
    {
      help: s.marginHelp,
    },
  ),
  showText: field.toggle(s.showText, true),
  fontSize: field.slider(
    s.fontSize,
    20,
    { min: 8, max: 48, step: 1, unit: s.px },
    { when: (values) => values.showText === true },
  ),
  dark: field.color(s.dark, '#000000'),
  light: field.color(s.light, '#ffffff'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type BarcodeFormat = Options['format'];

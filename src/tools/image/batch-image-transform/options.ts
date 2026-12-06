import { field, type FieldValue, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** Whether the options can add any border: a padding width, or a ratio reached by padding. */
function hasBorder(v: Record<string, FieldValue>): boolean {
  return Number(v.padding) > 0 || (v.ratioFit === 'pad' && v.padRatio !== 'original');
}

const RATIOS = {
  original: s.original,
  '1:1': s.square,
  '4:3': '4:3',
  '3:4': '3:4',
  '3:2': '3:2',
  '2:3': '2:3',
  '16:9': '16:9',
  '9:16': '9:16',
  '4:5': '4:5',
  '5:4': '5:4',
  '2:1': '2:1',
};

export const fields = {
  rotate: field.segmented(
    s.rotate,
    { '0': s.noTurn, '90': s.right, '180': s.halfTurn, '270': s.left },
    '0',
  ),
  flip: field.segmented(
    s.flip,
    { none: s.noFlip, horizontal: s.horizontal, vertical: s.vertical, both: s.both },
    'none',
    { help: s.flipHelp },
  ),
  ratio: field.select(s.ratio, RATIOS, 'original', {
    help: s.ratioHelp,
    when: (v) => v.ratioFit !== 'pad',
  }),
  // Its own field so that its label can say "pad": the one above is labelled for cropping.
  padRatio: field.select(s.padToRatio, RATIOS, '1:1', {
    help: s.padRatioHelp,
    when: (v) => v.ratioFit === 'pad',
  }),
  ratioFit: field.segmented(s.reachRatio, { crop: s.byCropping, pad: s.byPadding }, 'crop', {
    when: (v) => v.ratioFit === 'pad' || v.ratio !== 'original',
    help: s.reachRatioHelp,
  }),
  padding: field.number(s.padding, 0, {
    min: 0,
    max: 2000,
    step: 1,
    unit: s.px,
    help: s.paddingHelp,
  }),
  transparentPadding: field.toggle(s.transparentPadding, false, {
    when: (v) => hasBorder(v) && v.format !== 'jpeg',
  }),
  paddingColor: field.color(s.paddingColor, '#ffffff', {
    when: (v) => hasBorder(v) && (v.format === 'jpeg' || !v.transparentPadding),
  }),
  format: field.segmented(
    s.format,
    { keep: s.keepFormat, png: 'PNG', jpeg: 'JPEG', webp: s.webp },
    'keep',
    { help: s.formatHelp },
  ),
  quality: field.slider(
    s.quality,
    90,
    { min: 1, max: 100, step: 1, unit: '%' },
    { when: (v) => v.format === 'jpeg' || v.format === 'webp', help: s.qualityHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

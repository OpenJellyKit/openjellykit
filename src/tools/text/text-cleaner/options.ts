import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const COMPARES_TEXT = new Set(['az', 'za', 'natural', 'natural-desc']);

/** Seven presets open this tool with different values; their names are part of the contract. */
export const fields = {
  stripInvisible: field.toggle(s.stripInvisible, true, { help: s.stripInvisibleHelp }),
  trimLines: field.toggle(s.trimLines, true),
  collapseSpaces: field.toggle(s.collapseSpaces, true, { help: s.collapseSpacesHelp }),
  removeEmpty: field.toggle(s.removeEmpty, true),
  dedupe: field.toggle(s.dedupe, false),
  ignoreWhitespace: field.toggle(s.ignoreWhitespace, false, { when: (v) => v.dedupe === true }),
  order: field.select(
    s.order,
    {
      keep: s.orderKeep,
      az: s.orderAz,
      za: s.orderZa,
      natural: s.orderNatural,
      'natural-desc': s.orderNaturalDesc,
      shortest: s.orderShortest,
      longest: s.orderLongest,
      reverse: s.orderReverse,
      shuffle: s.orderShuffle,
    },
    'keep',
  ),
  ignoreCase: field.toggle(s.ignoreCase, false, {
    when: (v) => v.dedupe === true || COMPARES_TEXT.has(String(v.order)),
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

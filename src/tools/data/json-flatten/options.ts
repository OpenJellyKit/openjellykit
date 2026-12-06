import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  direction: field.segmented(
    s.direction,
    { flatten: s.flatten, unflatten: s.unflatten },
    'flatten',
  ),
  notation: field.segmented(s.notation, { dot: s.dotNotation, bracket: s.bracketNotation }, 'dot', {
    help: s.notationHelp,
  }),
  separator: field.select(
    s.separator,
    { dot: '.', slash: '/', underscore: '_', double: '__' },
    'dot',
    { when: (v) => v.notation === 'dot' },
  ),
  arrays: field.toggle(s.arrays, true, {
    help: s.arraysHelp,
    when: (v) => v.direction === 'unflatten' && v.notation === 'dot',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  level: field.segmented(
    s.compareBy,
    { lines: s.lines, words: s.words, chars: s.characters },
    'lines',
  ),
  ignoreCase: field.toggle(s.ignoreCase),
  ignoreWhitespace: field.toggle(s.ignoreWhitespaceChanges),
} satisfies Fields;

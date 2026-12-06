import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  unit: field.select(
    s.unit,
    { paragraphs: s.paragraphs, sentences: s.sentences, words: s.words, list: s.listItems },
    'paragraphs',
  ),
  count: field.number(s.count, 3, { min: 1, max: 5000, step: 1 }),
  classic: field.toggle(s.classic, true),
  format: field.segmented(
    s.format,
    { plain: s.plainText, html: s.html, markdown: s.markdown },
    'plain',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

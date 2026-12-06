import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const LEVELS = { '1': 'H1', '2': 'H2', '3': 'H3', '4': 'H4', '5': 'H5', '6': 'H6' } as const;

export const fields = {
  from: field.select(s.from, LEVELS, '2'),
  to: field.select(s.to, LEVELS, '3'),
  style: field.segmented(s.style, { dash: s.dash, star: s.star, numbered: s.numbered }, 'dash'),
  indent: field.segmented(s.indent, { '2': s.twoSpaces, '4': s.fourSpaces }, '2', {
    when: (v) => v.style !== 'numbered',
  }),
  links: field.toggle(s.links, true, { help: s.linksHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

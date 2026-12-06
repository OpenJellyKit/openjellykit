import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  headingStyle: field.segmented(s.headingStyle, { atx: s.atx, setext: s.setext }, 'atx', {
    help: s.headingHelp,
  }),
  bullet: field.segmented(s.bullet, { '-': '-', '*': '*', '+': '+' }, '-'),
  codeBlock: field.segmented(s.codeBlocks, { fenced: s.fenced, indented: s.indented }, 'fenced'),
  gfm: field.toggle(s.gfm, true, { help: s.gfmHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

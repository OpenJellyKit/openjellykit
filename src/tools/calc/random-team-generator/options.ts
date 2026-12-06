import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_NAMES, MAX_TEXT } from './logic';
import { s } from './strings';

export const fields = {
  names: field.text(s.names, s.sampleNames, {
    multiline: true,
    maxLength: MAX_TEXT,
    help: s.namesHelp,
  }),
  splitOn: field.segmented(s.splitOn, { lines: s.lines, commas: s.commas }, 'lines'),
  by: field.segmented(s.by, { teams: s.byTeams, size: s.bySize }, 'teams'),
  teams: field.number(s.teams, 3, {
    min: 2,
    max: MAX_NAMES,
    step: 1,
    when: (values) => values.by === 'teams',
  }),
  size: field.number(s.size, 4, {
    min: 1,
    max: MAX_NAMES,
    step: 1,
    help: s.sizeHelp,
    when: (values) => values.by === 'size',
  }),
  layout: field.segmented(s.layout, { blocks: s.blocks, lines: s.oneLineEach }, 'blocks'),
  merge: field.toggle(s.merge, false, { help: s.mergeHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

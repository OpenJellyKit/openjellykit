import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const adding = (v: Record<string, unknown>) => v.mode === 'add';

export const fields = {
  mode: field.segmented(s.mode, { add: s.add, strip: s.strip }, 'add'),
  start: field.number(s.start, 1, { min: 0, max: 1_000_000_000, step: 1, when: adding }),
  separator: field.select(
    s.separator,
    {
      dot: s.sepDot,
      colon: s.sepColon,
      paren: s.sepParen,
      pipe: s.sepPipe,
      tab: s.sepTab,
      space: s.sepSpace,
    },
    'dot',
    { when: adding },
  ),
  padding: field.select(
    s.padding,
    { none: s.padNone, zeros: s.padZeros, spaces: s.padSpaces },
    'none',
    { when: adding },
  ),
  skipBlank: field.toggle(s.skipBlank, false, { when: adding }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const forUsernames = { when: (values: Record<string, unknown>) => values.kind === 'username' };

export const fields = {
  kind: field.segmented(
    s.kind,
    { full: s.full, first: s.first, last: s.last, username: s.username },
    'full',
  ),
  length: field.segmented(s.length, { short: s.short, medium: s.medium, long: s.long }, 'medium'),
  separator: field.segmented(
    s.separator,
    { none: s.nothing, dot: s.dot, underscore: s.underscore },
    'none',
    forUsernames,
  ),
  digits: field.toggle(s.digits, true, { help: s.digitsHelp, ...forUsernames }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

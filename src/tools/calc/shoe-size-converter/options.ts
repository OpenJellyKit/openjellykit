import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  group: field.segmented(s.group, { men: s.men, women: s.women, kids: s.kids }, 'men'),
  system: field.select(
    s.system,
    { us: s.us, uk: s.uk, eu: s.eu, jp: s.jp, inches: s.inches },
    'us',
  ),
  size: field.number(s.size, 9, { min: 0, max: 60 }),
  bigKids: field.toggle(s.bigKids, false, {
    help: s.bigKidsHelp,
    when: (values) => values.group === 'kids' && (values.system === 'us' || values.system === 'uk'),
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type Group = Options['group'];
export type System = Options['system'];

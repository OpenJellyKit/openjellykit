import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  version: field.segmented(s.version, { v4: s.v4Random, v7: s.v7TimeOrdered }, 'v4'),
  uppercase: field.toggle(s.uppercase),
  hyphens: field.toggle(s.hyphens, true),
  braces: field.toggle(s.braces, false, {
    help: s.wrapsEachIdIn,
  }),
} satisfies Fields;

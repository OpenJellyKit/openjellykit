import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  s16: field.toggle(s.size(16), true, { help: s.help16 }),
  s24: field.toggle(s.size(24), false),
  s32: field.toggle(s.size(32), true, { help: s.help32 }),
  s48: field.toggle(s.size(48), true, { help: s.help48 }),
  s64: field.toggle(s.size(64), false),
  s128: field.toggle(s.size(128), false),
  s256: field.toggle(s.size(256), true, { help: s.help256 }),
  fit: field.segmented(s.fit, { contain: s.contain, cover: s.cover }, 'contain', {
    help: s.fitHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  ur: field.toggle(s.ownerRead, true),
  uw: field.toggle(s.ownerWrite, true),
  ux: field.toggle(s.ownerExecute, true),
  gr: field.toggle(s.groupRead, true),
  gw: field.toggle(s.groupWrite, false),
  gx: field.toggle(s.groupExecute, true),
  or: field.toggle(s.otherRead, true),
  ow: field.toggle(s.otherWrite, false),
  ox: field.toggle(s.otherExecute, true),
  setuid: field.toggle(s.setuid, false),
  setgid: field.toggle(s.setgid, false),
  sticky: field.toggle(s.sticky, false, { help: s.stickyHelp }),
  umask: field.text(s.umask, '022', {
    mono: true,
    maxLength: 4,
    inputMode: 'numeric',
    help: s.umaskHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;

/** The permission fields, highest bit first: setuid (04000) down to others execute (01). */
export const BIT_KEYS = [
  'setuid',
  'setgid',
  'sticky',
  'ur',
  'uw',
  'ux',
  'gr',
  'gw',
  'gx',
  'or',
  'ow',
  'ox',
] as const satisfies readonly (keyof Inputs)[];

export type BitKey = (typeof BIT_KEYS)[number];

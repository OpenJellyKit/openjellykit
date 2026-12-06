import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  style: field.segmented(
    s.style,
    { pkcs8: s.stylePkcs8, traditional: s.styleTraditional },
    'pkcs8',
    { help: s.styleHelp },
  ),
  publicOnly: field.toggle(s.publicOnly, false, { help: s.publicOnlyHelp }),
  kid: field.toggle(s.kid, false, { help: s.kidHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  password: field.text(s.password, '', {
    mono: true,
    placeholder: s.passwordPlaceholder,
    help: s.passwordHelp,
  }),
  name: field.text(s.archiveName, 'protected', { placeholder: s.archivePlaceholder }),
  hideNames: field.toggle(s.hideNames, false, { help: s.hideNamesHelp }),
  compression: field.segmented(
    s.compression,
    { normal: s.compressionNormal, store: s.compressionStore },
    'normal',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

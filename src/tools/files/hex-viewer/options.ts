import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  offset: field.text(s.offset, '', { mono: true, placeholder: '0x0', help: s.offsetHelp }),
  pageSize: field.select(
    s.pageSize,
    { '256': '256', '512': '512', '1024': '1,024', '4096': '4,096' },
    '512',
  ),
  columns: field.segmented(s.columns, { '8': '8', '16': '16' }, '16'),
  endian: field.segmented(s.endian, { little: s.little, big: s.big }, 'little'),
  find: field.text(s.find, '', { mono: true, placeholder: s.findPlaceholder }),
  findAs: field.segmented(s.findAs, { hex: s.findHex, text: s.findText }, 'hex'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

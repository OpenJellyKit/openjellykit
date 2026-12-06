import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode'),
  encoding: field.select(
    s.encoding,
    { base58: s.base58, base62: s.base62, ascii85: s.ascii85, z85: s.z85 },
    'base58',
    { help: s.encodingHelp },
  ),
  base62Order: field.segmented(
    s.base62Order,
    { upperFirst: s.upperFirst, lowerFirst: s.lowerFirst },
    'upperFirst',
    { help: s.base62OrderHelp, when: (values) => values.encoding === 'base62' },
  ),
  delimiters: field.toggle(s.delimiters, false, {
    help: s.delimitersHelp,
    when: (values) => values.encoding === 'ascii85' && values.mode === 'encode',
  }),
  bytesAs: field.segmented(s.bytesAs, { text: s.text, hex: s.hex }, 'text', {
    help: s.bytesAsHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

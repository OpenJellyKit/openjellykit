import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  direction: field.segmented(
    s.direction,
    { auto: s.auto, compress: s.compress, decompress: s.decompress },
    'auto',
    { help: s.directionHelp },
  ),
  format: field.select(s.format, { gzip: s.gzip, zlib: s.zlib, deflate: s.deflate }, 'gzip'),
  level: field.segmented(s.level, { '1': s.fastest, '6': s.balanced, '9': s.smallest }, '6', {
    when: (v) => v.direction !== 'decompress',
  }),
  keepName: field.toggle(s.keepName, true, {
    help: s.keepNameHelp,
    when: (v) => v.direction !== 'decompress' && v.format === 'gzip',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

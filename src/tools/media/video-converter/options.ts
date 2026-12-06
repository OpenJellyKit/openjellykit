import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  format: field.segmented(s.format, { mp4: s.mp4, webm: s.webm }, 'mp4', { help: s.formatHelp }),
  webmCodec: field.segmented(s.webmCodec, { vp9: s.vp9, vp8: s.vp8 }, 'vp9', {
    help: s.webmCodecHelp,
    when: (values) => values.format === 'webm',
  }),
  method: field.segmented(s.method, { auto: s.auto, reencode: s.reencode }, 'auto', {
    help: s.methodHelp,
    when: (values) => values.format === 'mp4',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

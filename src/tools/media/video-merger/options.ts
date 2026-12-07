import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** Most clips one join takes; `meta.ts` declares the same figure, which the page enforces. */
export const MAX_CLIPS = 20;

export const fields = {
  size: field.select(
    s.size,
    { first: s.sizeFirst, largest: s.sizeLargest, '1080p': s.size1080, '720p': s.size720 },
    'first',
    { help: s.sizeHelp },
  ),
  // Menus, not button rows: their labels are whole on the narrowest phone.
  framing: field.select(s.framing, { fit: s.framingFit, fill: s.framingFill }, 'fit', {
    help: s.framingHelp,
  }),
  audio: field.segmented(s.audio, { keep: s.audioKeep, drop: s.audioDrop }, 'keep'),
  format: field.select(
    s.format,
    { auto: s.formatAuto, mp4: s.formatMp4, webm: s.formatWebm },
    'auto',
    { help: s.formatHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

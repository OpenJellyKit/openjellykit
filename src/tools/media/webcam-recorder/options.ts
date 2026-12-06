import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  resolution: field.select(
    s.resolution,
    { best: s.best, '1080p': s.res1080, '720p': s.res720, '480p': s.res480 },
    '720p',
    { help: s.resolutionHelp },
  ),
  sound: field.toggle(s.sound, true, { help: s.soundHelp }),
  mirror: field.toggle(s.mirror, true, { help: s.mirrorHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

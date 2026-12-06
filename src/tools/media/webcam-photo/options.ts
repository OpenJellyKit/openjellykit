import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  resolution: field.select(
    s.resolution,
    { best: s.best, '1080p': s.res1080, '720p': s.res720, '480p': s.res480 },
    'best',
    { help: s.resolutionHelp },
  ),
  countdown: field.segmented(
    s.countdown,
    { '0': s.noCountdown, '3': s.seconds(3), '5': s.seconds(5), '10': s.seconds(10) },
    '0',
  ),
  format: field.segmented(s.format, { jpeg: 'JPEG', png: 'PNG' }, 'jpeg'),
  quality: field.slider(
    s.quality,
    92,
    { min: 50, max: 100, step: 1, unit: '%' },
    { when: (values) => values.format === 'jpeg' },
  ),
  mirror: field.toggle(s.mirror, true, { help: s.mirrorHelp }),
  saveMirrored: field.toggle(s.saveMirrored, false, { help: s.saveMirroredHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

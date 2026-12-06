import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  platform: field.segmented(
    s.platform,
    { all: s.allThree, tiktok: s.tiktok, reels: s.reels, shorts: s.shorts },
    'all',
  ),
  fit: field.segmented(s.fit, { contain: s.fitContain, cover: s.fitCover }, 'contain', {
    help: s.fitHelp,
  }),
  labels: field.toggle(s.labels, true),
  shade: field.slider(s.shade, 55, { min: 0, max: 90, step: 5, unit: '%' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type PlatformChoice = Options['platform'];
export type FitChoice = Options['fit'];

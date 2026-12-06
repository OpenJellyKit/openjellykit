import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  platforms: field.segmented(s.platforms, { both: s.both, ios: s.ios, android: s.android }, 'both'),
  fit: field.segmented(s.fit, { contain: s.contain, cover: s.cover }, 'contain', {
    help: s.fitHelp,
  }),
  padding: field.slider(
    s.padding,
    0,
    { min: 0, max: 30, step: 1, unit: '%' },
    { help: s.paddingHelp },
  ),
  background: field.color(s.background, '#ffffff', { help: s.backgroundHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** How long a fade can be, in seconds, and the steps it moves in. */
export const FADE_RANGE = { min: 0, max: 5, step: 0.5 } as const;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  fadeIn: field.slider(s.fadeIn, 0.5, { ...FADE_RANGE, unit: s.secondsUnit }),
  fadeOut: field.slider(s.fadeOut, 1, { ...FADE_RANGE, unit: s.secondsUnit }),
  normalize: field.toggle(s.normalize, true, { help: s.normalizeHelp }),
  format: field.segmented(s.format, { mp3: s.mp3, wav: s.wav }, 'mp3'),
  bitrate: field.select(
    s.bitrate,
    { '128': s.kbps128, '192': s.kbps192, '256': s.kbps256 },
    '192',
    { when: (values) => values.format === 'mp3' },
  ),
  loop: field.toggle(s.loop, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

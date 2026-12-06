import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  start: field.text(s.startAt, '0:00', { mono: true, placeholder: '0:00' }),
  end: field.text(s.endAt, '', { mono: true, placeholder: s.endOfVideo, help: s.timeHelp }),
  fadeIn: field.number(s.fadeIn, 0, { min: 0, max: 600, step: 0.1, unit: s.seconds }),
  fadeOut: field.number(s.fadeOut, 0, { min: 0, max: 600, step: 0.1, unit: s.seconds }),
  channels: field.segmented(s.channels, { keep: s.keepChannels, mono: s.mono }, 'keep'),
  format: field.select(
    s.saveAs,
    { wav: s.wav16, wav24: s.wav24, wav32f: s.wav32f, mp3: s.mp3 },
    'wav',
  ),
  bitrate: field.select(
    s.bitrate,
    {
      '128': s.kbps128,
      '192': s.kbps192,
      '256': s.kbps256,
      '320': s.kbps320,
    },
    '192',
    { when: (values) => values.format === 'mp3', help: s.bitrateHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  bitrate: field.select(
    s.bitrate,
    {
      '24': s.speechSmall,
      '32': s.speech,
      '48': s.speechClear,
      '64': s.musicSmall,
      '96': s.music,
      '128': s.musicHigh,
      '192': s.musicVeryHigh,
      '256': s.musicMax,
    },
    '96',
    { help: s.bitrateHelp },
  ),
  channels: field.segmented(
    s.channels,
    { keep: s.keepChannels, mono: s.mono, stereo: s.stereo },
    'keep',
  ),
  container: field.segmented(s.container, { ogg: s.ogg, webm: s.webm }, 'ogg', {
    help: s.containerHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
